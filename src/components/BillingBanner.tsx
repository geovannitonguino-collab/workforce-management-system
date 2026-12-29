import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BillingStatus } from '@/types/workforce';
import { getBillingStatus } from '@/lib/store';
import { BillingConfig, BillingCycle, billingConfig, billingProvider, openBillingPortal, startCardCheckout } from '@/lib/billing';
import { PRICE, YEAR_SAVING, monthlyTotal, yearlyTotal } from '@/lib/pricing';
import { CONTACT_EMAIL } from '@/lib/legal';
import { formatDate } from '@/lib/calculations';
import { currentLocale, tr, useT, type MessageKey } from '@/i18n';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertTriangle, Check, CreditCard, Loader2 } from 'lucide-react';

function daysLeft(iso?: string): number {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000));
}

const CARD_ERRORS = ['payments_not_configured', 'already_subscribed', 'no_card_subscription', 'not_allowed', 'checkout_failed', 'yearly_not_available'];
const cardError = (code: string) => tr(CARD_ERRORS.includes(code) ? (`bill.err.${code}` as MessageKey) : 'bill.err.generic');

/** One short line about the plan, for the strip. */
function summary(b: BillingStatus): string {
  const people = tr('bill.people', { count: `${b.employeeCount}${b.maxEmployees ? `/${b.maxEmployees}` : ''}` });
  switch (b.effective) {
    case 'suspended': return tr('bill.suspended');
    case 'trialing': return tr('bill.trial', { days: daysLeft(b.trialEndsAt), people });
    case 'expired': return tr('bill.expired', { people });
    case 'past_due': return tr('bill.pastDue');
    default:
      if (b.status === 'canceled') return tr('bill.canceled', { date: formatDate(b.currentPeriodEnd ?? b.trialEndsAt ?? new Date().toISOString()) });
      return `${b.planName} · ${b.currentPeriodEnd ? tr('bill.paidUntil', { date: formatDate(b.currentPeriodEnd) }) : tr('bill.active')} · ${people}`;
  }
}

/** What the director needs to know, in full, inside the dialog. */
function detail(b: BillingStatus): string | null {
  if (b.effective === 'suspended') return tr('bill.d.suspended', { email: CONTACT_EMAIL });
  if (b.effective === 'expired') return tr('bill.d.expired');
  if (b.effective === 'past_due') return tr('bill.d.pastDue');
  if (b.effective === 'trialing') return tr('bill.d.trial', { date: formatDate(b.trialEndsAt!) });
  if (!b.canAddEmployees && b.maxEmployees) return tr('bill.d.limit');
  return null;
}

/** Director-only: a one-line plan strip on the admin view, with a button that opens plans and payment. */
export default function BillingBanner() {
  const t = useT();
  const [b, setB] = useState<BillingStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [cfg, setCfg] = useState<BillingConfig>({ provider: null });
  const [provider, setProvider] = useState<string | null>(null);
  const [note, setNote] = useState<MessageKey | null>(null);

  useEffect(() => {
    getBillingStatus().then(setB);
    billingConfig().then(c => { setCfg(c); if (c.provider) billingProvider().then(setProvider); });
    // back from the card payment page: the plan changes once the payment provider confirms, usually within seconds
    const params = new URLSearchParams(window.location.search);
    const back = params.get('billing');
    if (back) {
      setNote(back === 'success' ? 'bill.back.success' : 'bill.back.cancel');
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
          {choosing ? t('bill.choose') : t('bill.manageBtn')}
        </Button>
        {note && <p className="text-xs w-full">{t(note)}</p>}
      </div>
      {open && <BillingDialog b={b} cfg={cfg} provider={provider} onClose={() => setOpen(false)} />}
    </>
  );
}

function BillingDialog({ b, cfg, provider, onClose }: { b: BillingStatus; cfg: BillingConfig; provider: string | null; onClose: () => void }) {
  const t = useT();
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
    if (err) setError(cardError(err));
    setBusy(null);
  };

  const plans: { cycle: BillingCycle; title: string; price: number; total: string; note: string; badge?: string }[] = [
    {
      cycle: 'year', title: t('bill.yearly'), price: PRICE.baseYearlyPerMonth,
      total: t('bill.perYear', { amount: yearlyTotal(people).toLocaleString(currentLocale()) }),
      note: t('bill.yearNote', { base: PRICE.baseYearlyPerMonth, people, seat: PRICE.seat }),
      badge: t('bill.save', { amount: YEAR_SAVING }),
    },
    {
      cycle: 'month', title: t('bill.monthly'), price: PRICE.base,
      total: t('bill.perMonth', { amount: monthlyTotal(people).toLocaleString(currentLocale()) }),
      note: t('bill.monthNote', { base: PRICE.base, people, seat: PRICE.seat }),
    },
  ];

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('bill.title')}</DialogTitle>
          <DialogDescription>{summary(b)}</DialogDescription>
        </DialogHeader>

        {info && <p className="text-sm rounded-xl bg-accent/50 border border-secondary/40 p-3">{info}</p>}

        {b.effective === 'suspended' ? null : paysByCard ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t('bill.paysByCard')}
            </p>
            <Button className="w-full gap-2" disabled={busy !== null} onClick={() => run('portal')}>
              {busy === 'portal' && <Loader2 className="h-4 w-4 animate-spin" />} {t('bill.portal')}
            </Button>
          </div>
        ) : !cfg.provider ? (
          <p className="text-sm">{t('bill.writeTo')} <a className="text-primary underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {plans.filter(p => p.cycle === 'month' || yearlyOn).map(p => (
              <div key={p.cycle} className={`rounded-2xl border p-4 flex flex-col gap-3 ${p.cycle === 'year' ? 'border-primary bg-primary/5' : 'border-border/60'}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{p.title}</h3>
                  {p.badge && <span className="text-[11px] font-semibold rounded-full bg-secondary text-secondary-foreground px-2 py-0.5">{p.badge}</span>}
                </div>
                <div>
                  <p className="display-num text-4xl font-medium">{p.price} <span className="text-sm font-sans text-muted-foreground">{t('bill.usdMonth')}</span></p>
                  <p className="text-xs text-muted-foreground">{t('bill.perSeat', { seat: PRICE.seat })}</p>
                </div>
                <div className="rounded-xl bg-muted/50 p-3">
                  <p className="text-sm font-semibold">{p.total}</p>
                  <p className="text-xs text-muted-foreground">{p.note}</p>
                </div>
                <Button className="w-full gap-2 mt-auto" variant={p.cycle === 'year' ? 'default' : 'outline'} disabled={busy !== null} onClick={() => run(p.cycle)}>
                  {busy === p.cycle && <Loader2 className="h-4 w-4 animate-spin" />}
                  {p.cycle === 'year' ? t('bill.payYearly') : t('bill.payMonthly')}
                </Button>
              </div>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

        <ul className="text-xs text-muted-foreground space-y-1">
          <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-success shrink-0" />{t('bill.taxes')}</li>
          <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-success shrink-0" />{t('bill.prorate')}</li>
          <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-success shrink-0" />{t('bill.cancelAnytime')}</li>
        </ul>
        <p className="text-xs text-muted-foreground">
          <Link className="underline" to="/terms" target="_blank">{t('bill.terms')}</Link> · <Link className="underline" to="/refunds" target="_blank">{t('bill.refunds')}</Link>
        </p>
      </DialogContent>
    </Dialog>
  );
}
