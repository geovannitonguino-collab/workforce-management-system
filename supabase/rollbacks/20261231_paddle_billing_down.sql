-- Revierte 20261231000001_paddle_billing.sql.
-- ATENCION: si alguna empresa ya paga con Paddle, su suscripción deja de poder llamarse 'paddle'.
-- Este script se detiene en ese caso para no romper datos.
begin;
do $$
begin
  if exists (select 1 from public.subscriptions where provider = 'paddle') then
    raise exception 'Hay empresas pagando con Paddle; cancele o migre esas suscripciones antes de revertir';
  end if;
end $$;

drop function if exists public.billing_apply_event(text, text, text, uuid, text, text, text, timestamptz, timestamptz);
drop function if exists public.billing_seat_list(text);
drop function if exists public.billing_org_lookup(text, text, text);

alter table public.subscriptions drop constraint if exists subscriptions_provider_check;
alter table public.subscriptions add constraint subscriptions_provider_check
  check (provider is null or provider in ('wompi', 'stripe'));
commit;
