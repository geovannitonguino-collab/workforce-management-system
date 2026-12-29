-- Revierte 20270104000001_paid_seats.sql.
-- Quita el límite de cupos pagados y deja billing_seat_context como estaba en 20270103000001.
begin;
drop trigger if exists employees_paid_seats on public.employees;
drop function if exists private.enforce_paid_seats();
drop function if exists public.billing_seat_state(uuid);
drop function if exists public.billing_set_seats(uuid, int, timestamptz);

drop function if exists public.billing_seat_context();
create function public.billing_seat_context()
returns table (org_id uuid, provider text, provider_subscription_id text, status text, is_director boolean)
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := private.current_org_id();
begin
  if org is null or not (private.is_admin() or private.is_manager()) then raise exception 'not allowed'; end if;
  return query
  select s.org_id, s.provider, s.provider_subscription_id, s.status, private.is_admin()
  from public.subscriptions s
  where s.org_id = org and s.locked_at is null;
end $$;
revoke all on function public.billing_seat_context() from public, anon;
grant execute on function public.billing_seat_context() to authenticated;

drop function if exists private.active_people(uuid, uuid);
alter table public.subscriptions drop column if exists seats_period_start;
alter table public.subscriptions drop column if exists seats_paid;
commit;
