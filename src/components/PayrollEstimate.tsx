import React, { useEffect, useMemo, useState } from 'react';
import { Employee } from '@/types/workforce';
import { Period } from '@/types/contract';
import { getContracts, getHolidays, getLeaveRequests, getOrganizationName, getOrgSettings, getPayAdjustments, getPayrollPayments, getTimeEntries } from '@/lib/store';
import { PayrollPayment } from '@/types/workforce';
import { buildPayslipHtml, printHtml } from '@/lib/printDocs';
import { getToday } from '@/lib/calculations';
import { formatMoney, runPayroll } from '@/lib/payrollRun';
import { periodFor, periodLabel, shiftPeriod } from '@/lib/periods';
import { Button } from '@/components/ui/button';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, DollarSign, Loader2, Printer } from 'lucide-react';
import { useT } from '@/i18n';
import { formatDate } from '@/lib/calculations';

interface Props { employee: Employee; }

/** The person's own estimated pay for a month, from their contract. */
export default function PayrollEstimate({ employee }: Props) {
  const t = useT();
  const [period, setPeriod] = useState<Period>(() => periodFor('month', getToday()));
  const [data, setData] = useState<Parameters<typeof runPayroll>[0] | null>(null);
  const [company, setCompany] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [payments, setPayments] = useState<PayrollPayment[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [contracts, entries, leaves, adjustments, holidays, org, companyName, paid] = await Promise.all([
        getContracts(employee.id), getTimeEntries(employee.id), getLeaveRequests(employee.id), getPayAdjustments(), getHolidays(), getOrgSettings(), getOrganizationName(),
        getPayrollPayments(period.from, period.to),
      ]);
      if (!alive) return;
      setCompany(companyName ?? '');
      setPayments(paid.filter(p => p.employeeId === employee.id).sort((a, b) => a.periodFrom.localeCompare(b.periodFrom)));
      setData({
        employees: [employee], contracts, entries, leaves, adjustments: adjustments.filter(a => a.employeeId === employee.id),
        holidays: holidays.map(h => h.date), timeZone: org?.timeZone ?? 'UTC', period,
      });
    })();
    return () => { alive = false; };
  }, [employee.id, period.from, period.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useMemo(() => (data ? runPayroll({ ...data, period }) : null), [data, period]);

  const row = run?.rows[0];
  const res = row?.result;
  const m = (n: number) => formatMoney(n, res?.currency ?? 'USD');

  return (
    <div className="stat-card space-y-4 scroll-mt-24" id="estimated-pay">
      <div className="flex items-center gap-2">
        <h3 className="text-lg font-semibold text-foreground flex items-center gap-2"><DollarSign className="h-5 w-5 text-primary" /> {t('pe.title')}</h3>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="outline" className="h-7 w-7 p-0" aria-label={t('pe.prev')} onClick={() => setPeriod(shiftPeriod('month', period, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-sm font-medium min-w-[9rem] text-center">{periodLabel(period)}</span>
          <Button size="sm" variant="outline" className="h-7 w-7 p-0" aria-label={t('pe.next')} onClick={() => setPeriod(shiftPeriod('month', period, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>

      {payments.map(p => (
        <p key={p.id} className="text-sm flex flex-wrap items-center gap-1.5 rounded-lg bg-success/10 text-success px-3 py-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="font-semibold">{t('pe.paidOn', { date: formatDate(p.paidOn) })}</span>
          <span className="text-foreground">· {formatMoney(p.amount, p.currency)}{p.periodFrom !== period.from || p.periodTo !== period.to ? ` · ${p.periodFrom} → ${p.periodTo}` : ''}</span>
          {p.note && <span className="w-full text-xs text-muted-foreground">{p.note}</span>}
        </p>
      ))}

      {!run ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : !res ? (
        <p className="text-sm text-muted-foreground">{t('pe.noContract')}</p>
      ) : (
        <>
          <div className="rounded-xl border border-border/60 divide-y divide-border/60 text-sm">
            <div className="flex justify-between px-4 py-2"><span>{t('pe.hours')}</span><span className="font-mono">{res.totalHours}</span></div>
            <div className="flex justify-between px-4 py-2"><span>{t('pe.base')}</span><span className="font-mono">{m(res.pay.base)}</span></div>
            {res.pay.surcharges > 0 && <div className="flex justify-between px-4 py-2"><span>{t('pe.surcharges')}</span><span className="font-mono">{m(res.pay.surcharges)}</span></div>}
            {res.pay.overtime > 0 && <div className="flex justify-between px-4 py-2"><span>{t('pe.overtime', { hours: res.overtimeHours })}</span><span className="font-mono">{m(res.pay.overtime)}</span></div>}
            {res.pay.paidLeave > 0 && <div className="flex justify-between px-4 py-2"><span>{t('pe.paidLeave')}</span><span className="font-mono">{m(res.pay.paidLeave)}</span></div>}
            {res.pay.unpaidDeduction > 0 && <div className="flex justify-between px-4 py-2"><span>{t('pe.unpaidLeave')}</span><span className="font-mono text-destructive">−{m(res.pay.unpaidDeduction)}</span></div>}
            {res.pay.commissions > 0 && <div className="flex justify-between px-4 py-2"><span>{t('pe.commissions')}</span><span className="font-mono">{m(res.pay.commissions)}</span></div>}
            {res.pay.reimbursements > 0 && <div className="flex justify-between px-4 py-2"><span>{t('pe.reimbursements')}</span><span className="font-mono">{m(res.pay.reimbursements)}</span></div>}
            {res.pay.deductions > 0 && <div className="flex justify-between px-4 py-2"><span>{t('pe.deductions')}</span><span className="font-mono text-destructive">−{m(res.pay.deductions)}</span></div>}
            {res.withheld > 0 && (
              <>
                <div className="flex justify-between px-4 py-2 bg-muted/40"><span className="font-semibold">{t('pe.gross')}</span><span className="font-mono">{m(res.gross)}</span></div>
                {res.deductionLines.filter(l => l.kind === 'deduction' && l.amount > 0).map(l => (
                  <div key={l.name} className="flex justify-between px-4 py-2"><span>{l.name}</span><span className="font-mono text-destructive">−{m(l.amount)}</span></div>
                ))}
              </>
            )}
            <div className="flex justify-between px-4 py-3 bg-primary/5"><span className="font-semibold">{res.withheld > 0 ? t('pe.net') : t('pe.total')}</span><span className="text-2xl font-bold text-primary">{m(res.net)}</span></div>
          </div>
          {res.warnings.map(w => (
            <p key={w} className="text-xs flex gap-1.5 text-foreground"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />{w}</p>
          ))}
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{t('pe.disclaimer')}</p>
            <Button size="sm" variant="outline" className="h-8 gap-1 shrink-0" onClick={() => setBlocked(!printHtml(buildPayslipHtml({ company, employee, period, result: res })))}>
              <Printer className="h-3.5 w-3.5" /> {t('pe.print')}
            </Button>
          </div>
          {blocked && <p className="text-xs text-destructive">{t('pe.popupBlocked')}</p>}
        </>
      )}
    </div>
  );
}
