-- ============================================================================
-- Cobro con Paddle (USD), mientras se define la empresa en EE. UU. para Stripe.
-- Reutiliza plans, subscriptions, la gracia de 7 días y el registro de eventos de
-- 20261230000001_stripe_billing.sql; solo agrega 'paddle' como proveedor y funciones
-- genéricas que únicamente el servidor (service_role) puede ejecutar.
-- Idempotente. Para revertir: supabase/rollbacks/20261231_paddle_billing_down.sql
-- ============================================================================

alter table public.subscriptions drop constraint if exists subscriptions_provider_check;
alter table public.subscriptions add constraint subscriptions_provider_check
  check (provider is null or provider in ('wompi', 'stripe', 'paddle'));

-- empresa y número de personas de una suscripción del proveedor dado (para el webhook)
create or replace function public.billing_org_lookup(p_provider text, p_customer text, p_subscription text)
returns table (org_id uuid, employee_count int)
language sql stable security definer set search_path = '' as $$
  select s.org_id, (select count(*)::int from public.employees e where e.org_id = s.org_id)
  from public.subscriptions s
  where s.provider = p_provider
    and ((p_subscription is not null and s.provider_subscription_id = p_subscription)
      or (p_customer is not null and s.provider_customer_id = p_customer))
  limit 1
$$;
revoke all on function public.billing_org_lookup(text, text, text) from public, anon, authenticated;
grant execute on function public.billing_org_lookup(text, text, text) to service_role;

-- suscripciones activas de un proveedor con su número de personas (para la sincronización diaria)
create or replace function public.billing_seat_list(p_provider text)
returns table (org_id uuid, provider_subscription_id text, status text, employee_count int)
language sql stable security definer set search_path = '' as $$
  select s.org_id, s.provider_subscription_id, s.status,
         (select count(*)::int from public.employees e where e.org_id = s.org_id)
  from public.subscriptions s
  where s.provider = p_provider and s.provider_subscription_id is not null and s.status in ('active', 'past_due')
$$;
revoke all on function public.billing_seat_list(text) from public, anon, authenticated;
grant execute on function public.billing_seat_list(text) to service_role;

-- aplica un evento ya verificado de cualquier proveedor. false si ya se había aplicado.
create or replace function public.billing_apply_event(
  p_provider text, p_event_id text, p_event_type text, p_org uuid, p_customer text, p_subscription text,
  p_status text, p_period_end timestamptz, p_canceled_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  new_status text := case p_status
    when 'active' then 'active' when 'trialing' then 'active'
    when 'past_due' then 'past_due' when 'unpaid' then 'past_due' when 'paused' then 'past_due'
    when 'canceled' then 'canceled' when 'incomplete_expired' then 'canceled'
    else null end;
  old public.subscriptions;
begin
  if p_provider not in ('stripe', 'paddle', 'wompi') then raise exception 'unknown provider'; end if;
  if p_event_id is null or p_org is null then raise exception 'event id and company are required'; end if;
  insert into private.payment_events (event_id, type, org_id) values (p_provider || ':' || p_event_id, p_event_type, p_org)
  on conflict (event_id) do nothing;
  if not found then return false; end if;

  select * into old from public.subscriptions where org_id = p_org for update;
  if not found then raise exception 'company not found'; end if;

  update public.subscriptions
     set provider = p_provider,
         provider_customer_id = coalesce(p_customer, provider_customer_id),
         provider_subscription_id = coalesce(p_subscription, provider_subscription_id),
         plan_id = case when new_status is not null then 'trackly' else plan_id end,
         status = coalesce(new_status, status),
         current_period_end = coalesce(p_period_end, current_period_end),
         canceled_at = case when new_status = 'canceled' then coalesce(p_canceled_at, now())
                            when new_status is not null then null else canceled_at end,
         past_due_since = case when new_status = 'past_due' then coalesce(past_due_since, now())
                               when new_status is not null then null else past_due_since end,
         trial_ends_at = case when new_status = 'active' then null else trial_ends_at end,
         updated_at = now()
   where org_id = p_org;

  if new_status is not null and new_status is distinct from old.status then
    insert into public.audit_log (org_id, actor_id, event, entity, entity_id, details)
    values (p_org, null, 'billing.' || new_status, 'organization', p_org,
            jsonb_build_object('by', initcap(p_provider), 'period_end', p_period_end));
  end if;
  return true;
end $$;
revoke all on function public.billing_apply_event(text, text, text, uuid, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.billing_apply_event(text, text, text, uuid, text, text, text, timestamptz, timestamptz) to service_role;
