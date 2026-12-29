-- Revierte 20270105000001_trial_30_days.sql: las empresas nuevas vuelven a tener 14 días de prueba.
-- No cambia las fechas de fin de prueba de empresas ya creadas.
update public.plans
   set trial_days = 14, description = 'Try everything for 14 days.'
 where id = 'trial';
