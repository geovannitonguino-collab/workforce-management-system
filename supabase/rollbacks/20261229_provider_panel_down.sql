-- Revierte 20261229000001_provider_panel.sql.
-- ATENCION: borra el rol de proveedor, el registro privado del proveedor y los pagos manuales,
-- y quita la suspensión y el bloqueo de todas las empresas. La bitácora de cada empresa se conserva.
begin;

drop function if exists public.provider_invite_target(uuid);
drop function if exists public.provider_set_locked(uuid, boolean, text);
drop function if exists public.provider_set_suspended(uuid, boolean, text);
drop function if exists public.provider_mark_paid(uuid, date, date, text, numeric, text, text, text);
drop function if exists public.provider_extend_trial(uuid, int);
drop function if exists public.provider_create_org(text, text, text, text);
drop function if exists public.provider_list_orgs();
drop function if exists public.provider_whoami();
drop function if exists public.get_org_access();

-- bloqueo total
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop policy if exists org_locked on public.%I', t.tablename);
    execute format('drop policy if exists suspended_insert on public.%I', t.tablename);
    execute format('drop policy if exists suspended_update on public.%I', t.tablename);
    execute format('drop policy if exists suspended_delete on public.%I', t.tablename);
  end loop;
end $$;
drop policy if exists trackly_org_locked on storage.objects;

-- ajustes de empresa sin la revisión de suspensión (versión de 20261104000001_contracts.sql)
create or replace function public.set_org_settings(p_time_zone text, p_country text, p_currency text)
returns void language plpgsql security definer set search_path = '' as $$
declare org uuid := private.current_org_id();
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'unknown time zone: %', left(coalesce(p_time_zone, ''), 60);
  end if;
  if p_currency is not null and p_currency !~ '^[A-Za-z]{3}$' then raise exception 'currency must be a 3-letter code'; end if;
  update public.organizations
     set time_zone = p_time_zone,
         country = nullif(left(trim(coalesce(p_country, '')), 60), ''),
         default_currency = upper(p_currency)
   where id = org;
  insert into public.audit_log (org_id, actor_id, event, entity, entity_id, details)
  values (org, private.current_employee_id(), 'org_settings.updated', 'organization', org,
          jsonb_build_object('time_zone', p_time_zone, 'country', p_country, 'currency', upper(p_currency)));
end $$;

-- estado de facturación sin 'suspended' (versión de 20261101000001_billing_foundation.sql)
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
         case when s.status = 'trialing' and s.trial_ends_at <= now() then 'expired'
              when s.status = 'canceled' and coalesce(s.current_period_end, s.canceled_at) <= now() then 'expired'
              when s.status = 'canceled' then 'active'
              else s.status end,
         s.trial_ends_at, s.current_period_end, s.max_emp, c.n,
         (case when s.status = 'trialing' and s.trial_ends_at <= now() then false
               when s.status = 'canceled' and coalesce(s.current_period_end, s.canceled_at) <= now() then false
               else true end)
         and (s.max_emp is null or c.n < s.max_emp)
  from s, c
$$;

drop function if exists private.org_unlocked();
drop function if exists private.org_admin_writable(uuid);
drop function if exists private.support_log(uuid, text, jsonb);
drop function if exists private.assert_platform_admin();
drop function if exists private.is_platform_admin();

alter table public.subscriptions
  drop column if exists suspended_at,
  drop column if exists suspension_reason,
  drop column if exists locked_at,
  drop column if exists lock_reason;

drop table if exists private.manual_payments;
drop table if exists private.provider_log;
drop table if exists private.platform_admins;

commit;
