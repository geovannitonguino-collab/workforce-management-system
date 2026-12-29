-- ============================================================================
-- Prueba gratis de 30 días (antes 14) para las empresas NUEVAS.
-- private.create_organization (20261103000001) lee plans.trial_days del plan 'trial' al crear cada empresa,
-- y provider_create_org la usa; por eso basta cambiar este valor.
-- No toca public.subscriptions: las empresas que ya existen conservan su fecha de fin de prueba.
-- Idempotente. Para revertir: supabase/rollbacks/20270105_trial_30_days_down.sql
-- ============================================================================
update public.plans
   set trial_days = 30, description = 'Try everything for 30 days.'
 where id = 'trial';
