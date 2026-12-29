-- Revierte 20270101000001_audit_holidays.sql.
-- Quita el registro automático de feriados. Las filas que ya quedaron en audit_log se conservan.
begin;
drop trigger if exists org_holidays_audit on public.org_holidays;
drop function if exists private.audit_holiday();
commit;
