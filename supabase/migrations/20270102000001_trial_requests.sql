-- Solicitudes de prueba gratis desde la página pública (formulario de la landing y de /pricing).
-- No son datos de ninguna empresa cliente: son contactos para Geovannix. Por eso viven en el esquema private
-- (no expuesto por la API) y no llevan org_id. Solo se escriben con public.request_trial (visitantes sin sesión)
-- y solo las lee el proveedor (private.assert_platform_admin).
-- Idempotente: se puede correr más de una vez.

create table if not exists private.trial_requests (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 1 and 100),
  company     text not null check (char_length(company) between 1 and 120),
  email       text not null check (char_length(email) between 3 and 200),
  team_size   int  not null check (team_size between 1 and 10000),
  country     text check (country is null or char_length(country) <= 60),
  message     text check (message is null or char_length(message) <= 1000),
  lang        text not null default 'es' check (lang in ('es', 'en')),
  status      text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  handled_at  timestamptz
);
create index if not exists trial_requests_created_idx on private.trial_requests (created_at desc);
create index if not exists trial_requests_email_idx on private.trial_requests (lower(email), created_at desc);
alter table private.trial_requests enable row level security;
revoke all on private.trial_requests from public, anon, authenticated;

-- Visitante sin sesión envía el formulario. Valida y limita abusos:
--   - el mismo correo más de 3 veces en 24 h: se ignora en silencio (responde true para no revelar nada)
--   - más de 30 solicitudes en total en la última hora: error 'busy'
create or replace function public.request_trial(
  p_name text, p_company text, p_email text, p_team_size int,
  p_country text default null, p_message text default null, p_lang text default 'es')
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_company text := btrim(coalesce(p_company, ''));
begin
  if v_name = '' or char_length(v_name) > 100 then raise exception 'invalid name'; end if;
  if v_company = '' or char_length(v_company) > 120 then raise exception 'invalid company'; end if;
  if char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email'; end if;
  if p_team_size is null or p_team_size < 1 or p_team_size > 10000 then raise exception 'invalid team size'; end if;
  if char_length(coalesce(p_country, '')) > 60 or char_length(coalesce(p_message, '')) > 1000 then raise exception 'too long'; end if;

  if (select count(*) from private.trial_requests where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'busy';
  end if;
  if (select count(*) from private.trial_requests where lower(email) = v_email and created_at > now() - interval '24 hours') >= 3 then
    return true;
  end if;

  insert into private.trial_requests (name, company, email, team_size, country, message, lang)
  values (v_name, v_company, v_email, p_team_size, nullif(btrim(coalesce(p_country, '')), ''),
          nullif(btrim(coalesce(p_message, '')), ''), case when p_lang = 'en' then 'en' else 'es' end);
  return true;
end $$;
revoke all on function public.request_trial(text, text, text, int, text, text, text) from public;
grant execute on function public.request_trial(text, text, text, int, text, text, text) to anon, authenticated;

-- Proveedor: lista de solicitudes (las más recientes primero)
create or replace function public.provider_trial_requests()
returns table (id uuid, created_at timestamptz, name text, company text, email text, team_size int,
               country text, message text, lang text, status text, handled_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  return query
  select t.id, t.created_at, t.name, t.company, t.email, t.team_size, t.country, t.message, t.lang, t.status, t.handled_at
  from private.trial_requests t order by t.created_at desc limit 500;
end $$;
revoke all on function public.provider_trial_requests() from public, anon;
grant execute on function public.provider_trial_requests() to authenticated;

-- Proveedor: marcar una solicitud como contactada o cerrada
create or replace function public.provider_set_trial_request_status(p_id uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  if p_status not in ('new', 'contacted', 'closed') then raise exception 'invalid status'; end if;
  update private.trial_requests
     set status = p_status, handled_at = case when p_status = 'new' then null else now() end
   where id = p_id;
  if not found then raise exception 'not found'; end if;
end $$;
revoke all on function public.provider_set_trial_request_status(uuid, text) from public, anon;
grant execute on function public.provider_set_trial_request_status(uuid, text) to authenticated;
