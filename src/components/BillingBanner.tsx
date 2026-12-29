import React, { useEffect, useState } from 'react';
import { BillingStatus } from '@/types/workforce';
import { getBillingStatus } from '@/lib/store';
import { BillingConfig, billingConfig, billingProvider, openBillingPortal, startCardCheckout } from '@/lib/billing';
import { formatDate } from '@/lib/calculations';
import PlansDialog from '@/components/PlansDialog';
import { Button } from '@/components/ui/button';
import { CreditCard, Loader2 } from 'lucide-react';

function daysLeft(iso?: string): number {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000));
}

const CARD_ERRORS: Record<string, string> = {
  payments_not_configured: 'Card payments are not available yet. / El pago con tarjeta aún no está disponible.',
  already_subscribed: 'Your company already pays by card: use "Manage billing". / Ya paga con tarjeta: use "Administrar pago".',
  no_card_subscription: 'There is no card subscription yet. / Aún no hay una suscripción con tarjeta.',
  not_allowed: 'Only a director can manage payments. / Solo un director puede gestionar los pagos.',
  checkout_failed: 'Could not open the payment page. Try again. / No se pudo abrir la página de pago.',
  yearly_not_available: 'The yearly plan is not available yet. / El plan anual aún no está disponible.',
};

/** Admin-only plan/usage strip, with card payment through Stripe when it is configured. */
export default function BillingBanner() {
  const [b, setB] = useState<BillingStatus | null>(null);
  const [plansOpen, setPlansOpen] = useState(false);
  const [cfg, setCfg] = useState<BillingConfig>({ provider: null });
  const [provider, setProvider] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    getBillingStatus().then(setB);
    billingConfig().then(c => { setCfg(c); if (c.provider) billingProvider().then(setProvider); });
    // back from the card payment page: the plan changes once the payment provider confirms, usually within seconds
    const params = new URLSearchParams(window.location.search);
    const back = params.get('billing');
    if (back) {
      setNote(back === 'success'
        ? 'Payment received. Your plan updates in a few seconds, once the payment is confirmed. / Pago recibido: su plan se actualiza en unos segundos, cuando se confirme el pago.'
        : 'Payment canceled. Nothing was charged. / Pago cancelado: no se cobró nada.');
      window.history.replaceState(null, '', window.location.pathname);
      if (back === 'success') window.setTimeout(() => { getBillingStatus().then(setB); billingProvider().then(setProvider); }, 6000);
    }
  }, []);
  if (!b) return null;

  const go = async (fn: (c: BillingConfig) => Promise<string | null>) => {
    setBusy(true); setNote(null);
    const err = await fn(cfg);
    if (err) setNote(CARD_ERRORS[err] ?? 'Something went wrong. Try again. / Algo falló, inténtelo de nuevo.');
    setBusy(false);
  };

  const usage = b.maxEmployees ? `${b.employeeCount}/${b.maxEmployees} employees` : `${b.employeeCount} employees`;
  const warn = b.effective === 'expired' || b.effective === 'past_due' || b.effective === 'suspended' || !b.canAddEmployees;

  let message = '';
  if (b.effective === 'suspended') message = 'Account suspended by Trackly support: time clock, leave requests and approvals keep working, but you cannot add people or change settings. Contact contacto@geovannix.com. / Cuenta suspendida por soporte de Trackly.';
  else if (b.effective === 'trialing') message = `Free trial: ${daysLeft(b.trialEndsAt)} day(s) left (ends ${formatDate(b.trialEndsAt!)}).`;
  else if (b.effective === 'expired') message = 'Your plan has expired. Time clock and leave requests keep working, but you cannot add employees.';
  else if (b.effective === 'past_due') message = 'Your last payment failed. Update your card within 7 days to keep adding people. / Su último pago falló: actualice la tarjeta en 7 días.';
  else if (b.status === 'canceled') message = `Subscription canceled. Access continues until ${formatDate(b.currentPeriodEnd ?? b.trialEndsAt ?? new Date().toISOString())}.`;
  else message = b.currentPeriodEnd ? `Subscription active until ${formatDate(b.currentPeriodEnd)}.` : 'Subscription active.';
  if (!warn && b.maxEmployees && b.employeeCount >= b.maxEmployees) message += ' Employee limit reached.';

  // a canceled card subscription can be paid again, so it gets the pay buttons, not "Manage billing"
  const paysByCard = provider !== null && provider === cfg.provider && (b.status === 'active' || b.status === 'past_due');
  const yearly = cfg.provider === 'paddle' && cfg.paddle?.yearly === true;

  return (
    <div className={`stat-card space-y-2 ${warn ? 'border-secondary/50 bg-accent/50' : ''}`}>
      <div className="flex flex-wrap items-center gap-3">
        <CreditCard className={`h-5 w-5 shrink-0 ${warn ? 'text-warning' : 'text-primary'}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{b.planName} · {usage}</p>
          <p className="text-xs text-muted-foreground">{message}</p>
        </div>
        {cfg.provider && b.effective !== 'suspended' && (
          paysByCard ? (
            <Button size="sm" variant="outline" className="h-8 gap-1" disabled={busy} onClick={() => go(openBillingPortal)}>
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Manage billing / Administrar pago
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="h-8 gap-1" disabled={busy} onClick={() => go(c => startCardCheckout(c, 'month'))}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {yearly ? 'Pay monthly / Pagar mensual' : 'Pay by card (USD) / Pagar con tarjeta'}
              </Button>
              {yearly && (
                <Button size="sm" variant="secondary" className="h-8 gap-1" disabled={busy} onClick={() => go(c => startCardCheckout(c, 'year'))}>
                  Pay yearly, save 168 USD / Pagar anual, ahorra 168 USD
                </Button>
              )}
            </div>
          )
        )}
        <button type="button" className="text-xs text-primary underline shrink-0" onClick={() => setPlansOpen(true)}>Change plan</button>
      </div>
      {note && <p className="text-xs">{note}</p>}
      <PlansDialog open={plansOpen} currentPlanId={b.planId} people={b.employeeCount} onClose={() => setPlansOpen(false)} />
    </div>
  );
}
