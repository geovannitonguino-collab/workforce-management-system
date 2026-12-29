-- ============================================================================
-- Personas que se activan más adelante (plan mensual pagado con tarjeta).
-- Al agregar a alguien un día que no es el de renovación, el director elige:
--   * activarla en la próxima renovación (se cobra en ese cobro), o
--   * activarla hoy pagando el mes completo de esa persona (lo cobra el servidor en Paddle).
-- Mientras active_from sea una fecha futura, la persona no puede marcar, pedir ausencias
-- ni pedir correcciones. Solo el servidor (service_role) puede cambiar active_from después
-- de crear la persona, para que nadie se active sin pagar.
-- No cambia las políticas existentes: agrega políticas restrictivas nuevas.
-- No toca datos existentes (la columna nace vacía = activa). Idempotente.
-- Para revertir: supabase/rollbacks/20270103_employee_active_from_down.sql
-- ============================================================================

alter table public.employees add column if not exists active_from date;

-- true si la persona ya está activa (o no existe: de eso se encargan las otras políticas)
create or replace function private.employee_is_active(p_emp uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select e.active_from is null or e.active_from <= current_date
                   from public.employees e where e.id = p_emp), true)
$$;
revoke all on function private.employee_is_active(uuid) from public, anon;
grant execute on function private.employee_is_active(uuid) to authenticated;

-- al crear: una fecha de hoy o pasada significa "activa ya".
-- al cambiar: solo el servidor (o el SQL Editor) puede mover active_from.
create or replace function private.guard_active_from()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.active_from is not null and new.active_from <= current_date then new.active_from := null; end if;
    return new;
  end if;
  if new.active_from is distinct from old.active_from
     and coalesce(auth.role(), 'service_role') <> 'service_role' then
    raise exception 'activation date can only change through billing';
  end if;
  return new;
end $$;

drop trigger if exists employees_guard_active_from on public.employees;
create trigger employees_guard_active_from before insert or update on public.employees
  for each row execute function private.guard_active_from();

-- políticas restrictivas: se suman a las existentes; nada se inserta para una persona aún no activa
drop policy if exists time_entries_insert_active on public.time_entries;
create policy time_entries_insert_active on public.time_entries as restrictive for insert to authenticated
  with check ((select private.employee_is_active(employee_id)));

drop policy if exists leave_insert_active on public.leave_requests;
create policy leave_insert_active on public.leave_requests as restrictive for insert to authenticated
  with check ((select private.employee_is_active(employee_id)));

drop policy if exists corr_insert_active on public.time_corrections;
create policy corr_insert_active on public.time_corrections as restrictive for insert to authenticated
  with check ((select private.employee_is_active(employee_id)));

-- contexto de cobro por persona para /api/paddle-seat (director o manager de la empresa)
create or replace function public.billing_seat_context()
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
