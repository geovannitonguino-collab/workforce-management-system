-- Revierte 20261228000001_mfa_for_enrolled_users.sql.
-- Después de esto, quien activó 2FA vuelve a poder leer datos con solo la contraseña
-- (la app igual le pedirá el código, pero la base ya no lo exige).
begin;
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop policy if exists mfa_required on public.%I', t.tablename);
  end loop;
end $$;
drop policy if exists trackly_mfa_required on storage.objects;
drop function if exists private.mfa_satisfied();
commit;
