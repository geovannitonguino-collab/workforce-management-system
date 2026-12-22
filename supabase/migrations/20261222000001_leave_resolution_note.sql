-- ============================================================================
-- Ausencias: motivo opcional al aprobar o rechazar, quién resolvió y cuándo
-- (mismo patrón que time_corrections: resolution_note, resolved_by, resolved_at).
--   * Solo quien ya puede resolver (director, o manager del empleado) escribe la nota:
--     la política leave_update no cambia.
--   * resolved_by y resolved_at los pone la base de datos al pasar de 'pending' a
--     'approved' o 'rejected'; nadie los puede falsificar desde el navegador.
--   * Fuera de ese momento, la nota y los datos de resolución no se pueden cambiar.
-- Idempotente. Para revertir: supabase/rollbacks/20261222_notifications_down.sql
-- ============================================================================

alter table public.leave_requests
  add column if not exists resolution_note text,
  add column if not exists resolved_by     uuid references public.employees(id) on delete set null,
  add column if not exists resolved_at     timestamptz;

alter table public.leave_requests drop constraint if exists leave_requests_resolution_note_len;
alter table public.leave_requests add constraint leave_requests_resolution_note_len
  check (resolution_note is null or length(resolution_note) <= 500);

create or replace function private.stamp_leave_resolution()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    new.resolved_by     := private.current_employee_id();
    new.resolved_at     := now();
    new.resolution_note := nullif(trim(coalesce(new.resolution_note, '')), '');
  else
    new.resolved_by     := old.resolved_by;
    new.resolved_at     := old.resolved_at;
    new.resolution_note := old.resolution_note;
  end if;
  return new;
end $$;

drop trigger if exists leave_requests_stamp_resolution on public.leave_requests;
create trigger leave_requests_stamp_resolution before update on public.leave_requests
  for each row execute function private.stamp_leave_resolution();
