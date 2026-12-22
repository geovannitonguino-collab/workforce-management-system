-- ============================================================================
-- Notificaciones dentro de la app (campanita).
--   * Las crea la base de datos con triggers cuando se aprueba o rechaza una
--     ausencia o una corrección de tiempo. El navegador no puede crearlas.
--   * Cada persona solo ve y marca como leídas las suyas, dentro de su empresa.
--   * Leerlas no las borra: el historial queda.
-- Idempotente. Para revertir: supabase/rollbacks/20261222_notifications_down.sql
-- ============================================================================

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  type        text not null check (type in ('leave.approved', 'leave.rejected', 'correction.approved', 'correction.rejected')),
  title       text not null check (length(title) between 1 and 200),
  body        text check (body is null or length(body) <= 1000),
  link        text check (link is null or link in ('leave-history', 'time-corrections')),
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_employee_idx on public.notifications (employee_id, created_at desc);
create index if not exists notifications_org_idx      on public.notifications (org_id);
alter table public.notifications enable row level security;

drop trigger if exists notifications_org_chk on public.notifications;
create trigger notifications_org_chk before insert on public.notifications
  for each row execute function private.enforce_child_org();

-- El navegador solo lee y marca read_at; no inserta ni borra.
revoke all on public.notifications from anon;
revoke all on public.notifications from authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

drop policy if exists notifications_select_own on public.notifications;
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_select_own on public.notifications for select to authenticated
  using (org_id = (select private.current_org_id()) and employee_id = (select private.current_employee_id()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (org_id = (select private.current_org_id()) and employee_id = (select private.current_employee_id()))
  with check (org_id = (select private.current_org_id()) and employee_id = (select private.current_employee_id()));

-- ---------------------------------------------------------------- ausencias
create or replace function private.notify_leave_resolved()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cat text := case new.category
    when 'pto' then 'PTO' when 'sick' then 'Sick leave / Incapacidad' when 'vacation' then 'Vacation / Vacaciones'
    when 'personal' then 'Personal' when 'family' then 'Family day / Día de la familia' else 'Other / Otro' end;
  dates text := new.start_date::text ||
    case when new.end_date::text <> new.start_date::text then ' → ' || new.end_date::text else '' end;
begin
  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    insert into public.notifications (org_id, employee_id, type, title, body, link)
    values (new.org_id, new.employee_id, 'leave.' || new.status,
            case new.status when 'approved' then 'Leave request approved / Solicitud de ausencia aprobada'
                            else 'Leave request rejected / Solicitud de ausencia rechazada' end,
            cat || ' · ' || dates ||
              case when new.resolution_note is not null then E'\n' || 'Response / Respuesta: ' || new.resolution_note else '' end,
            'leave-history');
  end if;
  return null;
end $$;

drop trigger if exists leave_requests_notify on public.leave_requests;
create trigger leave_requests_notify after update on public.leave_requests
  for each row execute function private.notify_leave_resolved();

-- ---------------------------------------------------------------- correcciones de tiempo
create or replace function private.notify_correction_resolved()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  what text := case new.kind
    when 'add' then 'Add a punch / Agregar marcación'
    when 'edit' then 'Change a punch / Cambiar marcación'
    else 'Remove a punch / Quitar marcación' end;
begin
  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    insert into public.notifications (org_id, employee_id, type, title, body, link)
    values (new.org_id, new.employee_id, 'correction.' || new.status,
            case new.status when 'approved' then 'Time correction approved / Corrección de tiempo aprobada'
                            else 'Time correction rejected / Corrección de tiempo rechazada' end,
            what || coalesce(' · ' || new.requested_date::text, '') ||
              case when new.resolution_note is not null then E'\n' || 'Response / Respuesta: ' || new.resolution_note else '' end,
            'time-corrections');
  end if;
  return null;
end $$;

drop trigger if exists time_corrections_notify on public.time_corrections;
create trigger time_corrections_notify after update on public.time_corrections
  for each row execute function private.notify_correction_resolved();
