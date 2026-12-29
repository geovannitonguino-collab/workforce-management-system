-- ============================================================================
-- Bitácora de feriados: cada alta, cambio o borrado en public.org_holidays queda en
-- public.audit_log, con el mismo patrón que private.audit_adjustment.
-- No cambia permisos ni RLS y no toca datos existentes. Idempotente.
-- Para revertir: supabase/rollbacks/20270101_audit_holidays_down.sql
-- ============================================================================

create or replace function private.audit_holiday()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.org_holidays;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  -- when a whole company is deleted its holidays go with it: nothing to record (and no company left to record it on)
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = r.org_id) then
    return null;
  end if;
  insert into public.audit_log (org_id, actor_id, event, entity, entity_id, details)
  values (r.org_id, private.current_employee_id(),
          case tg_op when 'INSERT' then 'holiday.created' when 'UPDATE' then 'holiday.updated' else 'holiday.deleted' end,
          'org_holiday', r.id,
          case when tg_op = 'UPDATE'
               then jsonb_build_object('date', new.date, 'name', new.name, 'previous_date', old.date, 'previous_name', old.name)
               else jsonb_build_object('date', r.date, 'name', r.name) end);
  return null;
end $$;

drop trigger if exists org_holidays_audit on public.org_holidays;
create trigger org_holidays_audit after insert or update or delete on public.org_holidays
  for each row execute function private.audit_holiday();
