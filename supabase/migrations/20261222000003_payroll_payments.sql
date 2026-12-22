-- ============================================================================
-- Registro de pagos de nómina por persona y período ("Pagado" / "Sin pagar").
--   * Solo el director marca o deshace un pago. Sin registro = "Sin pagar".
--   * El director ve todos los de su empresa; cada persona ve solo el suyo.
--     Los managers no ven los de su equipo.
--   * Se guarda el neto calculado en el momento de marcarlo (foto fija), para
--     avisar si el cálculo cambia después.
--   * Al marcar, la persona recibe una notificación; al deshacer, una de corrección.
--   * Todo queda en la bitácora. Trackly no mueve dinero: solo registra.
-- Requiere 20261222000002_notifications.sql. Idempotente.
-- Para revertir: supabase/rollbacks/20261222_payroll_payments_down.sql
-- ============================================================================

create table if not exists public.payroll_payments (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default private.current_org_id() references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  period_from date not null,
  period_to   date not null,
  currency    text not null check (currency ~ '^[A-Z]{3}$'),
  amount      numeric(14,2) not null check (amount >= 0),
  paid_on     date not null,
  note        text check (note is null or length(note) <= 500),
  marked_by   uuid references public.employees(id) on delete set null,
  marked_at   timestamptz not null default now(),
  constraint payroll_payments_period check (period_to >= period_from),
  unique (employee_id, period_from, period_to)
);
create index if not exists payroll_payments_org_idx      on public.payroll_payments (org_id, period_from);
create index if not exists payroll_payments_employee_idx on public.payroll_payments (employee_id, period_from desc);
alter table public.payroll_payments enable row level security;

drop trigger if exists payroll_payments_org_chk on public.payroll_payments;
create trigger payroll_payments_org_chk before insert on public.payroll_payments
  for each row execute function private.enforce_child_org();

-- quién lo marcó y cuándo lo pone la base de datos
create or replace function private.stamp_payroll_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.marked_by := private.current_employee_id();
  new.marked_at := now();
  new.note      := nullif(trim(coalesce(new.note, '')), '');
  return new;
end $$;
drop trigger if exists payroll_payments_stamp on public.payroll_payments;
create trigger payroll_payments_stamp before insert on public.payroll_payments
  for each row execute function private.stamp_payroll_payment();

revoke all on public.payroll_payments from anon;
revoke all on public.payroll_payments from authenticated;
grant select, insert, delete on public.payroll_payments to authenticated;

drop policy if exists payroll_payments_select on public.payroll_payments;
drop policy if exists payroll_payments_insert on public.payroll_payments;
drop policy if exists payroll_payments_delete on public.payroll_payments;
create policy payroll_payments_select on public.payroll_payments for select to authenticated
  using (org_id = (select private.current_org_id())
         and ((select private.is_admin()) or employee_id = (select private.current_employee_id())));
create policy payroll_payments_insert on public.payroll_payments for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_admin()));
create policy payroll_payments_delete on public.payroll_payments for delete to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_admin()));

-- ---------------------------------------------------------------- notificaciones: tipos y enlace nuevos
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('leave.approved', 'leave.rejected', 'correction.approved', 'correction.rejected', 'payment.paid', 'payment.unmarked'));
alter table public.notifications drop constraint if exists notifications_link_check;
alter table public.notifications add constraint notifications_link_check
  check (link is null or link in ('leave-history', 'time-corrections', 'estimated-pay'));

-- ---------------------------------------------------------------- aviso a la persona + bitácora
create or replace function private.on_payroll_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r public.payroll_payments;
  span text;
  money text;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  span  := r.period_from::text || ' → ' || r.period_to::text;
  money := to_char(r.amount, 'FM999,999,999,990.00') || ' ' || r.currency;

  if tg_op = 'INSERT' then
    insert into public.notifications (org_id, employee_id, type, title, body, link)
    values (r.org_id, r.employee_id, 'payment.paid', 'Payment recorded / Pago registrado',
            'Period / Período: ' || span || ' · ' || money || E'\n' || 'Paid on / Pagado el: ' || r.paid_on::text ||
              case when r.note is not null then E'\n' || r.note else '' end,
            'estimated-pay');
  else
    insert into public.notifications (org_id, employee_id, type, title, body, link)
    values (r.org_id, r.employee_id, 'payment.unmarked', 'Payment correction / Corrección de pago',
            'The payment for ' || span || ' was marked as not paid. / El pago del período ' || span || ' se marcó como no pagado.',
            'estimated-pay');
  end if;

  insert into public.audit_log (org_id, actor_id, event, entity, entity_id, details)
  values (r.org_id, private.current_employee_id(),
          case tg_op when 'INSERT' then 'payment.marked_paid' else 'payment.unmarked' end,
          'payroll_payment', r.id,
          jsonb_build_object('employee_id', r.employee_id, 'period_from', r.period_from, 'period_to', r.period_to,
                             'amount', r.amount, 'currency', r.currency, 'paid_on', r.paid_on, 'note', r.note));
  return null;
end $$;

drop trigger if exists payroll_payments_after on public.payroll_payments;
create trigger payroll_payments_after after insert or delete on public.payroll_payments
  for each row execute function private.on_payroll_payment();
