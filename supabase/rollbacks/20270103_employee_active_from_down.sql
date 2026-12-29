-- Revierte 20270103000001_employee_active_from.sql.
-- Quita las políticas restrictivas, el guardián, la función de contexto y la columna active_from.
-- Las personas que estaban "por activar" quedan activas de inmediato.
begin;
drop policy if exists time_entries_insert_active on public.time_entries;
drop policy if exists leave_insert_active on public.leave_requests;
drop policy if exists corr_insert_active on public.time_corrections;
drop trigger if exists employees_guard_active_from on public.employees;
drop function if exists private.guard_active_from();
drop function if exists private.employee_is_active(uuid);
drop function if exists public.billing_seat_context();
alter table public.employees drop column if exists active_from;
commit;
