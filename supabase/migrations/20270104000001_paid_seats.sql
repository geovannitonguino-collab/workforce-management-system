-- ============================================================================
-- Cupos pagados: una empresa que paga con tarjeta (Paddle) nunca tiene más personas activas
-- que cupos pagados en su período actual.
--   * seats_paid: cupos pagados del período actual (lo escribe solo el servidor: al pagar, al
--     renovar y al cobrar una persona nueva). NULL = sin límite (prueba gratis, transferencia).
--   * Si no hay cupo libre, una persona nueva solo puede crearse inactiva hasta la renovación
--     (active_from = fecha de renovación) o activarse pagando ahora (lo hace el servidor).
--   * Los cupos de más y los de personas borradas quedan libres hasta la renovación.
-- No cambia políticas ni migraciones anteriores; reemplaza billing_seat_context para agregar
-- los cupos. No toca datos existentes (seats_paid nace vacío y lo llena el servidor). Idempotente.
-- Para revertir: supabase/rollbacks/20270104_paid_seats_down.sql
-- ============================================================================

alter table public.subscriptions add column if not exists seats_paid int check (seats_paid is null or seats_paid >= 0);
alter table public.subscriptions add column if not exists seats_period_start timestamptz;

-- personas activas hoy en una empresa (las que esperan su fecha de activación no cuentan)
create or replace function private.active_people(p_org uuid, p_except uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.employees e
  where e.org_id = p_org and (p_except is null or e.id <> p_except)
    and (e.active_from is null or e.active_from <= current_date)
$$;
revoke all on function private.active_people(uuid, uuid) from public, anon, authenticated;

-- la regla: activar a alguien requiere un cupo libre; quedar inactivo solo hasta la renovación
create or replace function private.enforce_paid_seats()
returns trigger language plpgsql security definer set search_path = '' as $$
declare lim int; pend timestamptz;
begin
  select s.seats_paid, s.current_period_end into lim, pend
  from public.subscriptions s
  where s.org_id = new.org_id and s.provider = 'paddle' and s.status in ('active', 'past_due')
  for update;
  if lim is null then return new; end if;

  if new.active_from is not null and new.active_from > current_date then
    if pend is not null and new.active_from < (pend at time zone 'UTC')::date then
      raise exception 'seats: activation must be on the renewal date';
    end if;
    return new;
  end if;

  -- ya estaba activa: nada que revisar
  if tg_op = 'UPDATE' and (old.active_from is null or old.active_from <= current_date) then return new; end if;
  if private.active_people(new.org_id, new.id) >= lim then
    raise exception 'seats: no free paid seat';
  end if;
  return new;
end $$;

-- se dispara después de employees_guard_active_from (orden alfabético), que normaliza las fechas
drop trigger if exists employees_paid_seats on public.employees;
create trigger employees_paid_seats before insert or update of active_from on public.employees
  for each row execute function private.enforce_paid_seats();

-- estado de cupos de una empresa (solo el servidor)
create or replace function public.billing_seat_state(p_org uuid)
returns table (seats_paid int, seats_period_start timestamptz, active_count int, people_count int)
language sql stable security definer set search_path = '' as $$
  select s.seats_paid, s.seats_period_start, private.active_people(p_org),
         (select count(*)::int from public.employees e where e.org_id = p_org)
  from public.subscriptions s where s.org_id = p_org
$$;
revoke all on function public.billing_seat_state(uuid) from public, anon, authenticated;
grant execute on function public.billing_seat_state(uuid) to service_role;

-- fija los cupos pagados del período (solo el servidor)
create or replace function public.billing_set_seats(p_org uuid, p_seats int, p_period_start timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_seats is null or p_seats < 0 then raise exception 'invalid seats'; end if;
  update public.subscriptions
     set seats_paid = p_seats, seats_period_start = coalesce(p_period_start, seats_period_start), updated_at = now()
   where org_id = p_org;
end $$;
revoke all on function public.billing_set_seats(uuid, int, timestamptz) from public, anon, authenticated;
grant execute on function public.billing_set_seats(uuid, int, timestamptz) to service_role;

-- contexto para /api/paddle-seat, ahora con los cupos (director o manager de la empresa)
drop function if exists public.billing_seat_context();
create function public.billing_seat_context()
returns table (org_id uuid, provider text, provider_subscription_id text, status text, is_director boolean,
               seats_paid int, active_count int)
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := private.current_org_id();
begin
  if org is null or not (private.is_admin() or private.is_manager()) then raise exception 'not allowed'; end if;
  return query
  select s.org_id, s.provider, s.provider_subscription_id, s.status, private.is_admin(),
         s.seats_paid, private.active_people(org)
  from public.subscriptions s
  where s.org_id = org and s.locked_at is null;
end $$;
revoke all on function public.billing_seat_context() from public, anon;
grant execute on function public.billing_seat_context() to authenticated;
