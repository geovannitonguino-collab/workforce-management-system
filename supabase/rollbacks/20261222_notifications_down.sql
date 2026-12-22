-- Revierte 20261222000002_notifications.sql y 20261222000001_leave_resolution_note.sql.
-- ATENCION: borra todas las notificaciones y los motivos escritos al resolver ausencias.
-- Ejecutar en el SQL Editor de Supabase solo si quiere deshacer estos cambios.
begin;

-- notificaciones
drop trigger if exists time_corrections_notify on public.time_corrections;
drop trigger if exists leave_requests_notify on public.leave_requests;
drop function if exists private.notify_correction_resolved();
drop function if exists private.notify_leave_resolved();
drop table if exists public.notifications;

-- motivo al resolver ausencias
drop trigger if exists leave_requests_stamp_resolution on public.leave_requests;
drop function if exists private.stamp_leave_resolution();
alter table public.leave_requests drop constraint if exists leave_requests_resolution_note_len;
alter table public.leave_requests
  drop column if exists resolution_note,
  drop column if exists resolved_by,
  drop column if exists resolved_at;

commit;
