-- ============================================================================
-- Panel del proveedor (Geovannix): alta de empresas, prueba, pagos manuales,
-- suspensión y bloqueo total.
--   * El rol de proveedor vive en private.platform_admins (esquema que la API no
--     expone). Solo se agrega desde el SQL Editor. No es un rol de ninguna empresa.
--   * Toda acción del panel pasa por funciones public.provider_* que exigen ser
--     proveedor Y haber entrado con verificación en dos pasos (aal2).
--   * El panel ve datos de cuenta (nombre, plan, uso, directores). Nunca sueldos,
--     contratos, nómina, horas ni constancias.
--   * Suspensión = como un plan vencido: no se agregan empleados ni se hacen acciones
--     de administración, pero se puede fichar, pedir permisos y aprobarlos.
--   * Bloqueo total (seguridad/abuso) = nadie de la empresa ve ni escribe nada.
--   * Cada acción queda en la bitácora de la empresa como "Trackly soporte" y en el
--     registro privado del proveedor.
-- Requiere 20261228000001_mfa_for_enrolled_users.sql. Idempotente.
-- Para revertir: supabase/rollbacks/20261229_provider_panel_down.sql
-- ============================================================================

-- ---------------------------------------------------------------- 1. rol de proveedor
create table if not exists private.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);
revoke all on private.platform_admins from public, anon, authenticated;

create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;
revoke all on function private.is_platform_admin() from public, anon;
grant execute on function private.is_platform_admin() to authenticated;

create or replace function private.assert_platform_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'not allowed'; end if;
end $$;
revoke all on function private.assert_platform_admin() from public, anon, authenticated;

-- registro privado del proveedor (quién de Geovannix hizo qué)
create table if not exists private.provider_log (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid,
  org_id     uuid,
  action     text not null,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
revoke all on private.provider_log from public, anon, authenticated;

-- pagos registrados a mano (transferencias de pilotos)
create table if not exists private.manual_payments (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  period_start date not null,
  period_end   date not null check (period_end >= period_start),
  amount       numeric(14,2) check (amount is null or amount >= 0),
  currency     text check (currency is null or currency ~ '^[A-Z]{3}$'),
  reference    text check (reference is null or length(reference) <= 120),
  note         text check (note is null or length(note) <= 500),
  recorded_by  uuid,
  recorded_at  timestamptz not null default now()
);
revoke all on private.manual_payments from public, anon, authenticated;

-- bitácora: en la empresa como "Trackly soporte" + registro privado
create or replace function private.support_log(p_org uuid, p_event text, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (org_id, actor_id, event, entity, entity_id, details)
  values (p_org, null, p_event, 'organization', p_org, coalesce(p_details, '{}'::jsonb) || jsonb_build_object('by', 'Trackly soporte'));
  insert into private.provider_log (user_id, org_id, action, details) values (auth.uid(), p_org, p_event, coalesce(p_details, '{}'::jsonb));
end $$;
revoke all on function private.support_log(uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. suspensión y bloqueo
alter table public.subscriptions
  add column if not exists suspended_at      timestamptz,
  add column if not exists suspension_reason text check (suspension_reason is null or length(suspension_reason) <= 300),
  add column if not exists locked_at         timestamptz,
  add column if not exists lock_reason       text check (lock_reason is null or length(lock_reason) <= 300);

-- estado efectivo: 'suspended' se comporta como un plan vencido (mismas columnas que antes)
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
revoke all on function private.billing_state(uuid) from public, anon, authenticated;

create or replace function private.org_admin_writable(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.subscriptions s where s.org_id = p_org and s.suspended_at is not null);
$$;
revoke all on function private.org_admin_writable(uuid) from public, anon;
grant execute on function private.org_admin_writable(uuid) to authenticated;

create or replace function private.org_unlocked()
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.subscriptions s where s.org_id = private.current_org_id() and s.locked_at is not null);
$$;
revoke all on function private.org_unlocked() from public, anon;
grant execute on function private.org_unlocked() to authenticated;

-- suspensión: bloquea escrituras de administración (restrictivo, se suma a lo existente)
do $$
declare t text; cmd text;
begin
  foreach t in array array['employees', 'employee_contracts', 'pay_adjustments', 'payroll_payments', 'departments', 'org_holidays', 'contract_documents'] loop
    foreach cmd in array array['insert', 'update', 'delete'] loop
      execute format('drop policy if exists suspended_%s on public.%I', cmd, t);
      if cmd = 'insert' then
        execute format('create policy suspended_insert on public.%I as restrictive for insert to authenticated with check ((select private.org_admin_writable(org_id)))', t);
      elsif cmd = 'update' then
        execute format('create policy suspended_update on public.%I as restrictive for update to authenticated using ((select private.org_admin_writable(org_id))) with check ((select private.org_admin_writable(org_id)))', t);
      else
        execute format('create policy suspended_delete on public.%I as restrictive for delete to authenticated using ((select private.org_admin_writable(org_id)))', t);
      end if;
    end loop;
  end loop;
end $$;
-- fichar sigue permitido para la propia persona; cargar horas de otros (acción de administración) no
drop policy if exists suspended_insert on public.time_entries;
create policy suspended_insert on public.time_entries as restrictive for insert to authenticated
  with check (employee_id = (select private.current_employee_id()) or (select private.org_admin_writable(org_id)));

-- ajustes de empresa: la función es de servidor, así que la revisa por dentro
create or replace function public.set_org_settings(p_time_zone text, p_country text, p_currency text)
returns void language plpgsql security definer set search_path = '' as $$
declare org uuid := private.current_org_id();
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
  if not private.org_admin_writable(org) then raise exception 'account suspended'; end if;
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
revoke all on function public.set_org_settings(text, text, text) from public, anon;
grant execute on function public.set_org_settings(text, text, text) to authenticated;

-- bloqueo total: nadie de la empresa lee ni escribe nada (todas las tablas con RLS y sus archivos)
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format('drop policy if exists org_locked on public.%I', t.tablename);
    execute format('create policy org_locked on public.%I as restrictive for all to authenticated using ((select private.org_unlocked())) with check ((select private.org_unlocked()))', t.tablename);
  end loop;
end $$;
drop policy if exists trackly_org_locked on storage.objects;
create policy trackly_org_locked on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('medical-proofs', 'contract-files') or (select private.org_unlocked()))
  with check (bucket_id not in ('medical-proofs', 'contract-files') or (select private.org_unlocked()));

-- lo que la app necesita saber para mostrar el aviso correcto a cualquier persona de la empresa
create or replace function public.get_org_access()
returns text language sql stable security definer set search_path = '' as $$
  select case when s.locked_at is not null then 'locked'
              when s.suspended_at is not null then 'suspended'
              else 'ok' end
  from public.subscriptions s where s.org_id = private.current_org_id()
$$;
revoke all on function public.get_org_access() from public, anon;
grant execute on function public.get_org_access() to authenticated;

-- ---------------------------------------------------------------- 3. funciones del panel
-- ¿soy proveedor con 2FA? (cualquiera puede preguntarlo; a los demás les responde false)
create or replace function public.provider_whoami()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin();
$$;
revoke all on function public.provider_whoami() from public, anon;
grant execute on function public.provider_whoami() to authenticated;

-- lista de empresas: SOLO datos de cuenta
create or replace function public.provider_list_orgs()
returns table (org_id uuid, name text, created_at timestamptz, country text,
               plan_id text, plan_name text, status text, effective text, trial_ends_at timestamptz,
               current_period_end timestamptz, employee_count int, max_employees int,
               suspended_at timestamptz, suspension_reason text, locked_at timestamptz, lock_reason text,
               directors jsonb, last_manual_payment jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  return query
  select o.id, o.name, o.created_at, o.country,
         b.plan_id, b.plan_name, b.status, b.effective, b.trial_ends_at, b.current_period_end, b.employee_count, b.max_employees,
         s.suspended_at, s.suspension_reason, s.locked_at, s.lock_reason,
         coalesce((select jsonb_agg(jsonb_build_object('name', e.name, 'email', e.email, 'has_login', e.user_id is not null) order by e.name)
                   from public.employees e where e.org_id = o.id and e.role = 'director'), '[]'::jsonb),
         (select jsonb_build_object('period_start', m.period_start, 'period_end', m.period_end, 'amount', m.amount,
                                    'currency', m.currency, 'reference', m.reference, 'recorded_at', m.recorded_at)
          from private.manual_payments m where m.org_id = o.id order by m.recorded_at desc limit 1)
  from public.organizations o
  left join public.subscriptions s on s.org_id = o.id
  left join lateral private.billing_state(o.id) b on true
  order by o.created_at desc;
end $$;
revoke all on function public.provider_list_orgs() from public, anon;
grant execute on function public.provider_list_orgs() to authenticated;

-- crear empresa con su primer director (en prueba gratuita)
create or replace function public.provider_create_org(p_name text, p_director_email text, p_director_name text, p_country text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare oid uuid; em text := lower(trim(coalesce(p_director_email, '')));
begin
  perform private.assert_platform_admin();
  if length(trim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'company name must have 2 to 120 characters'; end if;
  if length(trim(coalesce(p_director_name, ''))) not between 2 and 120 then raise exception 'director name must have 2 to 120 characters'; end if;
  if em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'director email is not valid'; end if;
  if exists (select 1 from public.employees e where lower(e.email) = em) then
    raise exception 'that email already belongs to a person in another company';
  end if;
  oid := private.create_organization(trim(p_name), em, trim(p_director_name));
  if nullif(trim(coalesce(p_country, '')), '') is not null then
    update public.organizations set country = left(trim(p_country), 60) where id = oid;
  end if;
  perform private.support_log(oid, 'support.org_created', jsonb_build_object('name', trim(p_name), 'director_email', em));
  return oid;
end $$;
revoke all on function public.provider_create_org(text, text, text, text) from public, anon;
grant execute on function public.provider_create_org(text, text, text, text) to authenticated;

-- extender la prueba gratuita
create or replace function public.provider_extend_trial(p_org uuid, p_days int)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.subscriptions;
begin
  perform private.assert_platform_admin();
  if p_days is null or p_days not between 1 and 90 then raise exception 'days must be between 1 and 90'; end if;
  select * into s from public.subscriptions where org_id = p_org for update;
  if not found then raise exception 'company not found'; end if;
  if s.status <> 'trialing' then raise exception 'only companies on a free trial can be extended'; end if;
  update public.subscriptions
     set trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => p_days), updated_at = now()
   where org_id = p_org;
  perform private.support_log(p_org, 'support.trial_extended', jsonb_build_object('days', p_days));
end $$;
revoke all on function public.provider_extend_trial(uuid, int) from public, anon;
grant execute on function public.provider_extend_trial(uuid, int) to authenticated;

-- marcar a mano un periodo pagado (transferencia)
create or replace function public.provider_mark_paid(p_org uuid, p_period_start date, p_period_end date, p_plan_id text,
                                                     p_amount numeric default null, p_currency text default null,
                                                     p_reference text default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  if p_period_start is null or p_period_end is null or p_period_end < p_period_start then raise exception 'invalid period'; end if;
  if not exists (select 1 from public.plans where id = p_plan_id) then raise exception 'unknown plan'; end if;
  if not exists (select 1 from public.subscriptions where org_id = p_org) then raise exception 'company not found'; end if;
  insert into private.manual_payments (org_id, period_start, period_end, amount, currency, reference, note, recorded_by)
  values (p_org, p_period_start, p_period_end, p_amount, upper(nullif(trim(coalesce(p_currency, '')), '')),
          nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_note, '')), ''), auth.uid());
  update public.subscriptions
     set plan_id = p_plan_id, status = 'active', current_period_end = (p_period_end + 1)::timestamptz, canceled_at = null, updated_at = now()
   where org_id = p_org;
  perform private.support_log(p_org, 'support.period_marked_paid',
    jsonb_build_object('period_start', p_period_start, 'period_end', p_period_end, 'plan', p_plan_id,
                       'amount', p_amount, 'currency', upper(p_currency), 'reference', p_reference));
end $$;
revoke all on function public.provider_mark_paid(uuid, date, date, text, numeric, text, text, text) from public, anon;
grant execute on function public.provider_mark_paid(uuid, date, date, text, numeric, text, text, text) to authenticated;

-- suspender / reactivar (como plan vencido)
create or replace function public.provider_set_suspended(p_org uuid, p_suspend boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  if p_suspend and length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'write a reason'; end if;
  update public.subscriptions
     set suspended_at = case when p_suspend then now() else null end,
         suspension_reason = case when p_suspend then left(trim(p_reason), 300) else null end, updated_at = now()
   where org_id = p_org;
  if not found then raise exception 'company not found'; end if;
  perform private.support_log(p_org, case when p_suspend then 'support.suspended' else 'support.reactivated' end,
                              jsonb_build_object('reason', nullif(trim(coalesce(p_reason, '')), '')));
end $$;
revoke all on function public.provider_set_suspended(uuid, boolean, text) from public, anon;
grant execute on function public.provider_set_suspended(uuid, boolean, text) to authenticated;

-- bloqueo total por seguridad o abuso (acción separada)
create or replace function public.provider_set_locked(p_org uuid, p_lock boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  if p_lock and length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'write a reason'; end if;
  update public.subscriptions
     set locked_at = case when p_lock then now() else null end,
         lock_reason = case when p_lock then left(trim(p_reason), 300) else null end, updated_at = now()
   where org_id = p_org;
  if not found then raise exception 'company not found'; end if;
  perform private.support_log(p_org, case when p_lock then 'support.locked' else 'support.unlocked' end,
                              jsonb_build_object('reason', nullif(trim(coalesce(p_reason, '')), '')));
end $$;
revoke all on function public.provider_set_locked(uuid, boolean, text) from public, anon;
grant execute on function public.provider_set_locked(uuid, boolean, text) to authenticated;

-- para la función de invitación del servidor: a quién invitar (director sin login de esa empresa)
create or replace function public.provider_invite_target(p_org uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare em text;
begin
  perform private.assert_platform_admin();
  select e.email into em from public.employees e
   where e.org_id = p_org and e.role = 'director' and e.user_id is null
   order by e.created_at limit 1;
  if em is null then raise exception 'this company has no director waiting for an invitation'; end if;
  perform private.support_log(p_org, 'support.invitation_sent', jsonb_build_object('email', em));
  return em;
end $$;
revoke all on function public.provider_invite_target(uuid) from public, anon;
grant execute on function public.provider_invite_target(uuid) to authenticated;
