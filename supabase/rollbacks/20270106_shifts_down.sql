-- Revierte 20270106000001_shifts.sql.
-- Borra los turnos, sus avisos y la tolerancia. La bitácora (audit_log) se conserva: es historial.
-- La extensión btree_gist se deja instalada (no guarda datos y otra cosa podría usarla).
begin;
drop function if exists public.copy_previous_week(date);
drop function if exists public.publish_shifts(date);
drop table if exists public.shifts;          -- también quita sus triggers, políticas y la restricción de cruce
drop function if exists private.shifts_after_write();
drop function if exists private.shifts_before_write();
drop function if exists private.shift_label(date, text, text);
drop function if exists private.can_schedule(uuid);

-- avisos: se quitan los de turnos y se dejan las restricciones como estaban
delete from public.notifications where type in ('shift.published', 'shift.changed', 'shift.canceled') or link = 'schedule';
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('leave.approved', 'leave.rejected', 'correction.approved', 'correction.rejected', 'payment.paid', 'payment.unmarked'));
alter table public.notifications drop constraint if exists notifications_link_check;
alter table public.notifications add constraint notifications_link_check
  check (link is null or link in ('leave-history', 'time-corrections', 'estimated-pay'));

drop function if exists public.set_shift_grace(int);
revoke select (shift_grace_minutes) on public.organizations from authenticated;
alter table public.organizations drop column if exists shift_grace_minutes;
commit;
