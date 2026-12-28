-- Revierte 20261230000001_stripe_billing.sql.
-- Las suscripciones conservan su estado actual y los identificadores de Stripe ya guardados;
-- solo se quitan la gracia de 7 días, el registro de eventos y las funciones de Stripe.
begin;

drop function if exists public.stripe_apply_event(text, text, uuid, text, text, text, timestamptz, timestamptz);
drop function if exists public.stripe_org_lookup(text, text);
drop function if exists public.billing_checkout_context();

-- estado efectivo sin la gracia de 7 días (versión de 20261229000001_provider_panel.sql)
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
              when s.status = 'canceled' and coalesce(s.current_period_end, s.canceled_at) <= now() then 'expired'
              when s.status = 'canceled' then 'active'
              else s.status end,
         s.trial_ends_at, s.current_period_end, s.max_emp, c.n,
         (case when s.suspended_at is not null then false
               when s.status = 'trialing' and s.trial_ends_at <= now() then false
               when s.status = 'canceled' and coalesce(s.current_period_end, s.canceled_at) <= now() then false
               else true end)
         and (s.max_emp is null or c.n < s.max_emp)
  from s, c
$$;

drop table if exists private.payment_events;
alter table public.subscriptions drop column if exists past_due_since;

commit;
