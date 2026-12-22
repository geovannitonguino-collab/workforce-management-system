-- Revierte 20261222000003_payroll_payments.sql.
-- ATENCION: borra todos los registros de pagos y las notificaciones de pago.
-- La bitácora conserva los eventos payment.* ya registrados.
begin;

drop trigger if exists payroll_payments_after on public.payroll_payments;
drop trigger if exists payroll_payments_stamp on public.payroll_payments;
drop trigger if exists payroll_payments_org_chk on public.payroll_payments;
drop function if exists private.on_payroll_payment();
drop function if exists private.stamp_payroll_payment();
drop table if exists public.payroll_payments;

delete from public.notifications where type in ('payment.paid', 'payment.unmarked') or link = 'estimated-pay';
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('leave.approved', 'leave.rejected', 'correction.approved', 'correction.rejected'));
alter table public.notifications drop constraint if exists notifications_link_check;
alter table public.notifications add constraint notifications_link_check
  check (link is null or link in ('leave-history', 'time-corrections'));

commit;
