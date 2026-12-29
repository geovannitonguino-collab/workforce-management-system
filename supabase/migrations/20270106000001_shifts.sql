-- ============================================================================
-- Turnos semanales (versión básica) y tolerancia del control de cumplimiento.
--   * public.shifts: un turno por persona y día de inicio, en la hora local de la empresa. Puede pasar la
--     medianoche (si la hora de fin es menor o igual a la de inicio, termina al día siguiente).
--     starts_at / ends_at los calcula la base de datos con la zona horaria de la empresa.
--   * Dos turnos de la misma persona nunca se cruzan (restricción de exclusión, btree_gist).
--   * Borrador (published_at vacío): solo director y managers. Publicado: también la persona.
--   * Escriben el director (toda la empresa) y el manager (su equipo, no sus propios turnos).
--   * Cambiar o borrar un turno publicado avisa a la persona en la misma transacción: si el aviso
--     falla, el cambio no se guarda. Bitácora de crear, cambiar, borrar y publicar.
--   * organizations.shift_grace_minutes: tolerancia del control (10 por defecto), la cambia el director.
-- No toca datos existentes, la nómina ni el reloj. Idempotente.
-- Para revertir: supabase/rollbacks/20270106_shifts_down.sql
-- ============================================================================

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------- tolerancia por empresa
alter table public.organizations add column if not exists shift_grace_minutes int not null default 10
  check (shift_grace_minutes between 0 and 120);
grant select (shift_grace_minutes) on public.organizations to authenticated;

create or replace function public.set_shift_grace(p_minutes int)
returns void language plpgsql security definer set search_path = '' as $$
declare org uuid := private.current_org_id();
begin
  if org is null or not private.is_admin() then raise exception 'admin only'; end if;
  if not private.org_admin_writable(org) then raise exception 'account suspended'; end if;
  if p_minutes is null or p_minutes not between 0 and 120 then raise exception 'grace must be between 0 and 120 minutes'; end if;
  update public.organizations set shift_grace_minutes = p_minutes where id = org;
  insert into public.audit_log (org_id, actor_id, event, entity, entity_id, details)
  values (org, private.current_employee_id(), 'org_settings.shift_grace', 'organization', org, jsonb_build_object('minutes', p_minutes));
end $$;
revoke all on function public.set_shift_grace(int) from public, anon;
grant execute on function public.set_shift_grace(int) to authenticated;

-- ---------------------------------------------------------------- tabla
create table if not exists public.shifts (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default private.current_org_id() references public.organizations(id) on delete cascade,
  employee_id  uuid not null references public.employees(id) on delete cascade,
  shift_date   date not null,
  start_time   text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time     text not null check (end_time   ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  note         text check (note is null or length(note) <= 300),
  published_at timestamptz,
  created_by   uuid references public.employees(id) on delete set null,
  updated_by   uuid references public.employees(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint shifts_length check (ends_at > starts_at and ends_at - starts_at <= interval '24 hours')
);
create index if not exists shifts_org_date_idx      on public.shifts (org_id, shift_date);
create index if not exists shifts_employee_start_idx on public.shifts (employee_id, starts_at);
alter table public.shifts enable row level security;

-- sin turnos cruzados para la misma persona (el operador de uuid viene de btree_gist, donde esté instalada)
do $$
declare s text;
begin
  if not exists (select 1 from pg_constraint where conname = 'shifts_no_overlap' and conrelid = 'public.shifts'::regclass) then
    select n.nspname into s from pg_extension x join pg_namespace n on n.oid = x.extnamespace where x.extname = 'btree_gist';
    execute format('alter table public.shifts add constraint shifts_no_overlap exclude using gist '
                   '(employee_id %I.gist_uuid_ops with =, tstzrange(starts_at, ends_at, %L) with &&)', s, '[)');
  end if;
end $$;

-- ---------------------------------------------------------------- validación y horas reales
create or replace function private.shifts_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare tz text; act date; local_start timestamp; local_end timestamp;
begin
  if tg_op = 'UPDATE' and (new.employee_id <> old.employee_id or new.org_id <> old.org_id) then
    raise exception 'a shift cannot move to another person';
  end if;
  select o.time_zone into tz from public.organizations o where o.id = new.org_id;
  select e.active_from into act from public.employees e where e.id = new.employee_id and e.org_id = new.org_id;
  if not found then raise exception 'employee does not belong to this organization'; end if;
  if act is not null and new.shift_date < act then
    raise exception 'shifts: person is not active until %', act;
  end if;
  local_start := new.shift_date + new.start_time::time;
  local_end   := (new.shift_date + case when new.end_time::time <= new.start_time::time then 1 else 0 end) + new.end_time::time;
  new.starts_at := local_start at time zone coalesce(tz, 'UTC');
  new.ends_at   := local_end   at time zone coalesce(tz, 'UTC');
  new.updated_by := private.current_employee_id();
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := private.current_employee_id();
    new.created_at := now();
    new.published_at := null;              -- todo turno nace en borrador; se publica con publish_shifts
  end if;
  return new;
end $$;

drop trigger if exists shifts_before_write on public.shifts;
create trigger shifts_before_write before insert or update on public.shifts
  for each row execute function private.shifts_before_write();

-- ---------------------------------------------------------------- permisos
revoke all on public.shifts from anon;
revoke all on public.shifts from authenticated;
grant select, delete on public.shifts to authenticated;
grant insert (org_id, employee_id, shift_date, start_time, end_time, note) on public.shifts to authenticated;
grant update (shift_date, start_time, end_time, note) on public.shifts to authenticated;

-- quien arma el horario de esa persona: el director, o su manager (no sus propios turnos)
create or replace function private.can_schedule(p_emp uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_manage_employee(p_emp)
     and (private.is_admin() or p_emp is distinct from private.current_employee_id())
$$;
revoke all on function private.can_schedule(uuid) from public, anon;
grant execute on function private.can_schedule(uuid) to authenticated;

drop policy if exists shifts_select on public.shifts;
drop policy if exists shifts_insert on public.shifts;
drop policy if exists shifts_update on public.shifts;
drop policy if exists shifts_delete on public.shifts;
create policy shifts_select on public.shifts for select to authenticated
  using (org_id = (select private.current_org_id())
         and ((select private.can_manage_employee(employee_id))
              or (employee_id = (select private.current_employee_id()) and published_at is not null)));
create policy shifts_insert on public.shifts for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.can_schedule(employee_id)));
create policy shifts_update on public.shifts for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.can_schedule(employee_id)))
  with check (org_id = (select private.current_org_id()) and (select private.can_schedule(employee_id)));
create policy shifts_delete on public.shifts for delete to authenticated
  using (org_id = (select private.current_org_id()) and (select private.can_schedule(employee_id)));

-- mismos bloqueos que el resto de tablas: cuenta suspendida (no se escribe) y bloqueada (nada)
drop policy if exists suspended_insert on public.shifts;
drop policy if exists suspended_update on public.shifts;
drop policy if exists suspended_delete on public.shifts;
drop policy if exists org_locked on public.shifts;
create policy suspended_insert on public.shifts as restrictive for insert to authenticated
  with check ((select private.org_admin_writable(org_id)));
create policy suspended_update on public.shifts as restrictive for update to authenticated
  using ((select private.org_admin_writable(org_id))) with check ((select private.org_admin_writable(org_id)));
create policy suspended_delete on public.shifts as restrictive for delete to authenticated
  using ((select private.org_admin_writable(org_id)));
create policy org_locked on public.shifts as restrictive for all to authenticated
  using ((select private.org_unlocked())) with check ((select private.org_unlocked()));

-- ---------------------------------------------------------------- avisos: tipos y enlace nuevos
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('leave.approved', 'leave.rejected', 'correction.approved', 'correction.rejected', 'payment.paid', 'payment.unmarked',
                  'shift.published', 'shift.changed', 'shift.canceled'));
alter table public.notifications drop constraint if exists notifications_link_check;
alter table public.notifications add constraint notifications_link_check
  check (link is null or link in ('leave-history', 'time-corrections', 'estimated-pay', 'schedule'));

-- "2027-01-04 22:00-06:00"
create or replace function private.shift_label(p_date date, p_start text, p_end text)
returns text language sql immutable set search_path = '' as $$
  select p_date::text || ' ' || p_start || '-' || p_end
$$;

-- ---------------------------------------------------------------- aviso + bitácora en cada cambio
create or replace function private.shifts_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.shifts; changed boolean;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  -- si se borra la persona o la empresa entera, no hay a quién avisar ni qué registrar
  if tg_op = 'DELETE' and (not exists (select 1 from public.employees e where e.id = old.employee_id)
                           or not exists (select 1 from public.organizations o where o.id = old.org_id)) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    changed := (new.shift_date, new.start_time, new.end_time, new.note) is distinct from (old.shift_date, old.start_time, old.end_time, old.note);
    if not changed then return null; end if;   -- publicar solo cambia published_at: lo registra publish_shifts
  end if;

  insert into public.audit_log (org_id, actor_id, event, entity, entity_id, details)
  values (r.org_id, private.current_employee_id(),
          case tg_op when 'INSERT' then 'shift.created' when 'UPDATE' then 'shift.updated' else 'shift.deleted' end,
          'shift', r.id,
          case tg_op
            when 'UPDATE' then jsonb_build_object('employee_id', r.employee_id, 'published', old.published_at is not null,
                                                  'from', private.shift_label(old.shift_date, old.start_time, old.end_time),
                                                  'to', private.shift_label(new.shift_date, new.start_time, new.end_time))
            else jsonb_build_object('employee_id', r.employee_id, 'published', r.published_at is not null,
                                    'shift', private.shift_label(r.shift_date, r.start_time, r.end_time))
          end);

  -- solo un turno ya publicado avisa; un borrador nunca lo vio nadie
  if tg_op = 'UPDATE' and old.published_at is not null then
    insert into public.notifications (org_id, employee_id, type, title, body, link)
    values (r.org_id, r.employee_id, 'shift.changed', 'Shift changed / Turno cambiado',
            private.shift_label(old.shift_date, old.start_time, old.end_time) || ' → ' ||
            private.shift_label(new.shift_date, new.start_time, new.end_time) ||
            coalesce(E'\n' || new.note, ''), 'schedule');
  elsif tg_op = 'DELETE' and old.published_at is not null then
    insert into public.notifications (org_id, employee_id, type, title, body, link)
    values (r.org_id, r.employee_id, 'shift.canceled', 'Shift canceled / Turno cancelado',
            private.shift_label(old.shift_date, old.start_time, old.end_time), 'schedule');
  end if;
  return null;
end $$;

drop trigger if exists shifts_after_write on public.shifts;
create trigger shifts_after_write after insert or update or delete on public.shifts
  for each row execute function private.shifts_after_write();

-- ---------------------------------------------------------------- publicar una semana
-- Publica los borradores de esa semana (lunes a domingo) que quien llama puede programar.
-- Un aviso por persona. Devuelve cuántos turnos publicó.
create or replace function public.publish_shifts(p_week_start date)
returns int language plpgsql security definer set search_path = '' as $$
declare org uuid := private.current_org_id(); monday date; n int; people int;
begin
  if org is null or not (private.is_admin() or private.is_manager()) then raise exception 'not allowed'; end if;
  if not private.org_admin_writable(org) or not private.org_unlocked() then raise exception 'account suspended'; end if;
  if p_week_start is null then raise exception 'week is required'; end if;
  monday := date_trunc('week', p_week_start)::date;

  with done as (
    update public.shifts s set published_at = now()
     where s.org_id = org and s.published_at is null
       and s.shift_date between monday and monday + 6
       and private.can_schedule(s.employee_id)
    returning s.employee_id, private.shift_label(s.shift_date, s.start_time, s.end_time) as label
  ), notes as (
    insert into public.notifications (org_id, employee_id, type, title, body, link)
    select org, d.employee_id, 'shift.published', 'New schedule published / Nuevo horario publicado',
           'Week / Semana ' || monday::text || E'\n' || left(string_agg(d.label, E'\n' order by d.label), 900), 'schedule'
      from done d group by d.employee_id
    returning 1
  )
  select (select count(*) from done), (select count(*) from notes) into n, people;

  if n > 0 then
    insert into public.audit_log (org_id, actor_id, event, entity, entity_id, details)
    values (org, private.current_employee_id(), 'shift.published', 'schedule', null,
            jsonb_build_object('week_start', monday, 'shifts', n, 'people', people));
  end if;
  return n;
end $$;
revoke all on function public.publish_shifts(date) from public, anon;
grant execute on function public.publish_shifts(date) to authenticated;

-- ---------------------------------------------------------------- copiar la semana anterior
-- Copia como borrador los turnos de la semana anterior de las personas que quien llama puede programar.
-- Omite los que se cruzarían con un turno existente o caen antes de la activación de la persona.
create or replace function public.copy_previous_week(p_week_start date)
returns table (copied int, skipped int) language plpgsql security definer set search_path = '' as $$
declare org uuid := private.current_org_id(); monday date; s record; ok int := 0; bad int := 0;
begin
  if org is null or not (private.is_admin() or private.is_manager()) then raise exception 'not allowed'; end if;
  if not private.org_admin_writable(org) or not private.org_unlocked() then raise exception 'account suspended'; end if;
  if p_week_start is null then raise exception 'week is required'; end if;
  monday := date_trunc('week', p_week_start)::date;

  for s in select x.employee_id, x.shift_date, x.start_time, x.end_time, x.note
             from public.shifts x
            where x.org_id = org and x.shift_date between monday - 7 and monday - 1
              and private.can_schedule(x.employee_id)
            order by x.shift_date, x.start_time loop
    begin
      insert into public.shifts (org_id, employee_id, shift_date, start_time, end_time, note)
      values (org, s.employee_id, s.shift_date + 7, s.start_time, s.end_time, s.note);
      ok := ok + 1;
    exception when exclusion_violation or raise_exception then
      bad := bad + 1;
    end;
  end loop;
  return query select ok, bad;
end $$;
revoke all on function public.copy_previous_week(date) from public, anon;
grant execute on function public.copy_previous_week(date) to authenticated;
