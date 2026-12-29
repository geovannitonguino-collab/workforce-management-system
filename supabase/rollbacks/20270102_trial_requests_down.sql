-- Revierte 20270102000001_trial_requests.sql.
-- ATENCION: borra las solicitudes de prueba guardadas. Se detiene si hay alguna; expórtelas antes
-- (select * from private.trial_requests) y borre la tabla a mano si de verdad quiere perderlas.
begin;
do $$
begin
  if to_regclass('private.trial_requests') is not null and exists (select 1 from private.trial_requests) then
    raise exception 'Hay solicitudes de prueba guardadas; expórtelas antes de revertir';
  end if;
end $$;
drop function if exists public.provider_set_trial_request_status(uuid, text);
drop function if exists public.provider_trial_requests();
drop function if exists public.request_trial(text, text, text, int, text, text, text);
drop table if exists private.trial_requests;
commit;
