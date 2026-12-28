-- ============================================================================
-- Cobro con Stripe (USD) sobre las tablas existentes plans y subscriptions.
--   * El navegador nunca escribe la suscripción. Solo la función del servidor del
--     webhook (con la clave de servicio, después de verificar la firma de Stripe)
--     llama a stripe_apply_event, que solo puede ejecutar el rol service_role.
--   * Cada evento de Stripe se aplica una sola vez (tabla privada de eventos).
--   * Pago fallido: 7 días de gracia; después la cuenta queda como plan vencido
--     (no se agregan empleados; fichar y pedir permisos siguen funcionando).
--   * Cada cambio de estado queda en la bitácora de la empresa como "Stripe".
-- Requiere 20261229000001_provider_panel.sql. Idempotente.
-- Para revertir: supabase/rollbacks/20261230_stripe_billing_down.sql
-- ============================================================================

alter table public.subscriptions
  add column if not exists past_due_since timestamptz;

create table if not exists private.payment_events (
  event_id    text primary key,
  type        text not null,
  org_id      uuid,
  received_at timestamptz not null default now()
);
revoke all on private.payment_events from public, anon, authenticated;

-- estado efectivo: igual que antes + 7 días de gracia tras un pago fallido (mismas columnas)
create or replace function private.billing_state(p_org uuid)
returns table (plan_id text, plan_name text, status text, effective text, trial_ends_at timestamptz,
               current_period_end timestamptz, max_employees int, employee_count int, can_add_employees boolean)
language sql stable security definer set search_path = '' as $$
  with s as (
    select s.*, p.name as plan_name, p.max_employees as max_emp
    from public.subscriptions s join public.plans p on p.id = s.plan_id
    where s.org_id = p_org
  ), c as (select count(*)::int as n from public.employees where org_id = p_org)
  select s.plan_id, s.plan_name, s.status,
         case when s.suspended_at is not null then 'suspended'
              when s.status = 'trialing' and s.trial_ends_at <= now() then 'expired'
              when s.status = 'past_due' and s.past_due_since <= now() - interval '7 days' then 'expired'
              when s.status = 'canceled' and coalesce(s.current_period_end, s.canceled_at) <= now() then 'expired'
              when s.status = 'canceled' then 'active'
              else s.status end,
         s.trial_ends_at, s.current_period_end, s.max_emp, c.n,
         (case when s.suspended_at is not null then false
               when s.status = 'trialing' and s.trial_ends_at <= now() then false
               when s.status = 'past_due' and s.past_due_since <= now() - interval '7 days' then false
               when s.status = 'canceled' and coalesce(s.current_period_end, s.canceled_at) <= now() then false
               else true end)
         and (s.max_emp is null or c.n < s.max_emp)
  from s, c
$$;
revoke all on function private.billing_state(uuid) from public, anon, authenticated;

-- para el botón de pago: solo el director de su propia empresa (y nunca una empresa bloqueada)
create or replace function public.billing_checkout_context()
returns table (org_id uuid, org_name text, employee_count int, provider text, provider_customer_id text, status text)
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := private.current_org_id();
begin
  if org is null or not private.is_admin() then raise exception 'not allowed'; end if;
  if exists (select 1 from public.subscriptions s where s.org_id = org and s.locked_at is not null) then raise exception 'not allowed'; end if;
  return query
  select o.id, o.name, (select count(*)::int from public.employees e where e.org_id = o.id),
         s.provider, s.provider_customer_id, s.status
  from public.organizations o left join public.subscriptions s on s.org_id = o.id
  where o.id = org;
end $$;
revoke all on function public.billing_checkout_context() from public, anon;
grant execute on function public.billing_checkout_context() to authenticated;

-- usado por el webhook: empresa y número de personas de una suscripción de Stripe
create or replace function public.stripe_org_lookup(p_customer text, p_subscription text)
returns table (org_id uuid, employee_count int)
language sql stable security definer set search_path = '' as $$
  select s.org_id, (select count(*)::int from public.employees e where e.org_id = s.org_id)
  from public.subscriptions s
  where (p_subscription is not null and s.provider_subscription_id = p_subscription)
     or (p_customer is not null and s.provider_customer_id = p_customer)
  limit 1
$$;
revoke all on function public.stripe_org_lookup(text, text) from public, anon, authenticated;
grant execute on function public.stripe_org_lookup(text, text) to service_role;

-- aplica un evento de Stripe ya verificado. Devuelve false si ese evento ya se había aplicado.
create or replace function public.stripe_apply_event(
  p_event_id text, p_event_type text, p_org uuid, p_customer text, p_subscription text,
  p_status text, p_period_end timestamptz, p_canceled_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  new_status text := case p_status
    when 'active' then 'active' when 'trialing' then 'active'
    when 'past_due' then 'past_due' when 'unpaid' then 'past_due' when 'paused' then 'past_due'
    when 'canceled' then 'canceled' when 'incomplete_expired' then 'canceled'
    else null end;  -- 'incomplete' y otros: no cambian el estado
  old public.subscriptions;
begin
  if p_event_id is null or p_org is null then raise exception 'event id and company are required'; end if;
  insert into private.payment_events (event_id, type, org_id) values (p_event_id, p_event_type, p_org)
  on conflict (event_id) do nothing;
  if not found then return false; end if;

  select * into old from public.subscriptions where org_id = p_org for update;
  if not found then raise exception 'company not found'; end if;

  update public.subscriptions
     set provider = 'stripe',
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
            jsonb_build_object('by', 'Stripe', 'period_end', p_period_end));
  end if;
  return true;
end $$;
revoke all on function public.stripe_apply_event(text, text, uuid, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.stripe_apply_event(text, text, uuid, text, text, text, timestamptz, timestamptz) to service_role;
