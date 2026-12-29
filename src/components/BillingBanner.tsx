import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BillingStatus } from '@/types/workforce';
import { getBillingStatus } from '@/lib/store';
import { BillingConfig, BillingCycle, billingConfig, billingProvider, openBillingPortal, startCardCheckout } from '@/lib/billing';
import { PRICE, YEAR_SAVING, monthlyTotal, yearlyTotal } from '@/lib/pricing';
import { CONTACT_EMAIL } from '@/lib/legal';
import { formatDate } from '@/lib/calculations';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertTriangle, Check, CreditCard, Loader2 } from 'lucide-react';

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
const GENERIC_ERROR = 'Something went wrong. Try again. / Algo falló, inténtelo de nuevo.';

/** One short line about the plan, for the strip. */
function summary(b: BillingStatus): string {
  const people = `${b.employeeCount}${b.maxEmployees ? `/${b.maxEmployees}` : ''} people / personas`;
  switch (b.effective) {
    case 'suspended': return 'Account suspended / Cuenta suspendida';
    case 'trialing': return `Free trial · ${daysLeft(b.trialEndsAt)} days left / Prueba gratis · quedan ${daysLeft(b.trialEndsAt)} días · ${people}`;
    case 'expired': return `Plan expired / Plan vencido · ${people}`;
    case 'past_due': return 'Payment failed / Pago fallido';
    default:
      if (b.status === 'canceled') return `Canceled, access until / Cancelado, acceso hasta ${formatDate(b.currentPeriodEnd ?? b.trialEndsAt ?? new Date().toISOString())}`;
      return `${b.planName} · ${b.currentPeriodEnd ? `paid until / pagado hasta ${formatDate(b.currentPeriodEnd)}` : 'active / activo'} · ${people}`;
  }
}

/** What the director needs to know, in full, inside the dialog. */
function detail(b: BillingStatus): string | null {
  if (b.effective === 'suspended') return `Trackly support suspended the account: time clock, leave requests and approvals keep working, but you cannot add people or change settings. Write to ${CONTACT_EMAIL}. / Soporte de Trackly suspendió la cuenta: el reloj, los permisos y las aprobaciones siguen funcionando, pero no puede agregar personas ni cambiar ajustes.`;
  if (b.effective === 'expired') return 'Your plan has expired. Time clock and leave requests keep working, but you cannot add people until you pay. / Su plan venció: el reloj y los permisos siguen funcionando, pero no puede agregar personas hasta pagar.';
  if (b.effective === 'past_due') return 'Your last payment failed. Update your card within 7 days to keep adding people. / Su último pago falló: actualice la tarjeta en 7 días para seguir agregando personas.';
  if (b.effective === 'trialing') return `Your free trial ends on ${formatDate(b.trialEndsAt!)}. Choose a plan before then to keep adding people. / Su prueba gratis termina el ${formatDate(b.trialEndsAt!)}. Elija un plan antes para seguir agregando personas.`;
  if (!b.canAddEmployees && b.maxEmployees) return 'You reached the people limit of your plan. / Llegó al límite de personas de su plan.';
  return null;
}

/** Director-only: a one-line plan strip on the admin view, with a button that opens plans and payment. */
export default function BillingBanner() {
  const [b, setB] = useState<BillingStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [cfg, setCfg] = useState<BillingConfig>({ provider: null });
  const [provider, setProvider] = useState<string | null>(null);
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

  // a trial with 3 days or less, an expired plan, a failed payment or a suspension needs the director's attention
  const urgent = b.effective === 'expired' || b.effective === 'past_due' || b.effective === 'suspended' || !b.canAddEmployees
    || (b.effective === 'trialing' && daysLeft(b.trialEndsAt) <= 3);
  const choosing = b.effective === 'trialing' || b.effective === 'expired' || b.status === 'canceled';

  return (
    <>
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border px-4 py-2.5 ${urgent ? 'border-secondary/60 bg-accent/50' : 'border-border/60 bg-card'}`}>
        {urgent ? <AlertTriangle className="h-4 w-4 text-warning shrink-0" /> : <CreditCard className="h-4 w-4 text-primary shrink-0" />}
        <p className="text-sm min-w-0 flex-1">{summary(b)}</p>
        <Button size="sm" variant={urgent ? 'default' : 'outline'} className="h-8" onClick={() => setOpen(true)}>
          {choosing ? 'Choose a plan / Elegir plan' : 'Plan & billing / Plan y pago'}
        </Button>
        {note && <p className="text-xs w-full">{note}</p>}
      </div>
      {open && <BillingDialog b={b} cfg={cfg} provider={provider} onClose={() => setOpen(false)} />}
    </>
  );
}

function BillingDialog({ b, cfg, provider, onClose }: { b: BillingStatus; cfg: BillingConfig; provider: string | null; onClose: () => void }) {
  const [busy, setBusy] = useState<BillingCycle | 'portal' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const people = Math.max(1, b.employeeCount);
  // a canceled card subscription can be paid again, so it gets the plans, not "Manage billing"
  const paysByCard = provider !== null && provider === cfg.provider && (b.status === 'active' || b.status === 'past_due');
  const yearlyOn = cfg.provider === 'paddle' && cfg.paddle?.yearly === true;
  const info = detail(b);

  const run = async (what: BillingCycle | 'portal') => {
    setBusy(what); setError(null);
    const err = what === 'portal' ? await openBillingPortal(cfg) : await startCardCheckout(cfg, what);
    if (err) setError(CARD_ERRORS[err] ?? GENERIC_ERROR);
    setBusy(null);
  };

  const plans: { cycle: BillingCycle; title: string; price: number; total: string; note: string; badge?: string }[] = [
    {
      cycle: 'year', title: 'Yearly / Anual', price: PRICE.baseYearlyPerMonth,
      total: `${yearlyTotal(people).toLocaleString('en-US')} USD per year / al año`,
      note: `(${PRICE.baseYearlyPerMonth} + ${people} × ${PRICE.seat}) × 12, billed once a year / se cobra una vez al año`,
      badge: `Save / Ahorra ${YEAR_SAVING} USD`,
    },
    {
      cycle: 'month', title: 'Monthly / Mensual', price: PRICE.base,
      total: `${monthlyTotal(people).toLocaleString('en-US')} USD per month / al mes`,
      note: `${PRICE.base} + ${people} × ${PRICE.seat}, billed every month / se cobra cada mes`,
    },
  ];

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Plan & billing / Plan y pago</DialogTitle>
          <DialogDescription>{summary(b)}</DialogDescription>
        </DialogHeader>

        {info && <p className="text-sm rounded-xl bg-accent/50 border border-secondary/40 p-3">{info}</p>}

        {b.effective === 'suspended' ? null : paysByCard ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Your company pays by card. Change the card, see invoices or cancel from the billing portal.
              {' '}/ Su empresa paga con tarjeta: cambie la tarjeta, vea facturas o cancele desde el portal de pago.
            </p>
            <Button className="w-full gap-2" disabled={busy !== null} onClick={() => run('portal')}>
              {busy === 'portal' && <Loader2 className="h-4 w-4 animate-spin" />} Manage billing / Administrar pago
            </Button>
          </div>
        ) : !cfg.provider ? (
          <p className="text-sm">To choose a plan, write to / Para elegir un plan escriba a <a className="text-primary underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {plans.filter(p => p.cycle === 'month' || yearlyOn).map(p => (
              <div key={p.cycle} className={`rounded-2xl border p-4 flex flex-col gap-3 ${p.cycle === 'year' ? 'border-primary bg-primary/5' : 'border-border/60'}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{p.title}</h3>
                  {p.badge && <span className="text-[11px] font-semibold rounded-full bg-secondary text-secondary-foreground px-2 py-0.5">{p.badge}</span>}
                </div>
                <div>
                  <p className="display-num text-4xl font-medium">{p.price} <span className="text-sm font-sans text-muted-foreground">USD / month / mes</span></p>
                  <p className="text-xs text-muted-foreground">per company + {PRICE.seat} USD per person / por empresa + {PRICE.seat} USD por persona</p>
                </div>
                <div className="rounded-xl bg-muted/50 p-3">
                  <p className="text-sm font-semibold">{p.total}</p>
                  <p className="text-xs text-muted-foreground">{p.note}</p>
                </div>
                <Button className="w-full gap-2 mt-auto" variant={p.cycle === 'year' ? 'default' : 'outline'} disabled={busy !== null} onClick={() => run(p.cycle)}>
                  {busy === p.cycle && <Loader2 className="h-4 w-4 animate-spin" />}
                  {p.cycle === 'year' ? 'Pay yearly / Pagar anual' : 'Pay monthly / Pagar mensual'}
                </Button>
              </div>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

        <ul className="text-xs text-muted-foreground space-y-1">
          <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-success shrink-0" />Taxes included. Card payments are processed by Paddle.com. / Impuestos incluidos; el cobro lo procesa Paddle.com.</li>
          <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-success shrink-0" />Yearly: people added later are charged for the part of the year left. / Anual: las personas que agregue después se cobran por lo que falta del año.</li>
          <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-success shrink-0" />Cancel anytime; amounts already charged are not refunded. / Cancele cuando quiera; lo ya cobrado no se reembolsa.</li>
        </ul>
        <p className="text-xs text-muted-foreground">
          <Link className="underline" to="/terms" target="_blank">Terms / Términos</Link> · <Link className="underline" to="/refunds" target="_blank">Refunds / Reembolsos</Link>
        </p>
      </DialogContent>
    </Dialog>
  );
}
