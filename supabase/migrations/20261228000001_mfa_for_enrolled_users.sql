-- ============================================================================
-- Verificación en dos pasos (TOTP): la base de datos la exige SOLO a quien la activó.
--   * Quien no tiene un factor verificado no nota ningún cambio.
--   * Quien sí lo tiene necesita una sesión con el segundo paso (aal2) para leer o
--     escribir cualquier dato de Trackly; con solo la contraseña (aal1) no ve nada.
--   * Es una política RESTRICTIVA: se suma a las existentes, no las reemplaza.
-- Idempotente. Para revertir: supabase/rollbacks/20261228_mfa_for_enrolled_users_down.sql
-- ============================================================================

create or replace function private.mfa_satisfied()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke all on function private.mfa_satisfied() from public, anon;
grant execute on function private.mfa_satisfied() to authenticated;

-- todas las tablas de public que tienen RLS
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format('drop policy if exists mfa_required on public.%I', t.tablename);
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()))', t.tablename);
  end loop;
end $$;

-- archivos privados de Trackly
drop policy if exists trackly_mfa_required on storage.objects;
create policy trackly_mfa_required on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('medical-proofs', 'contract-files') or (select private.mfa_satisfied()))
  with check (bucket_id not in ('medical-proofs', 'contract-files') or (select private.mfa_satisfied()));
