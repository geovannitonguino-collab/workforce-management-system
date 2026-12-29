import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Employee } from '@/types/workforce';
import { AdjustmentKind, ContractRecord, HourKind, Period } from '@/types/contract';
import {
  addPayAdjustment, deletePayAdjustment, getContracts, getHolidays, getLeaveRequests, getOrganizationName, getOrgSettings, getPayAdjustments, getTimeEntries,
  getPayrollPayments, markPayrollPaid, unmarkPayrollPaid,
} from '@/lib/store';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog';
import { buildPayslipHtml, printHtml } from '@/lib/printDocs';
import { getToday } from '@/lib/calculations';
import { toCsv } from '@/lib/csv';
import { runPayroll, formatMoney, PayAdjustmentRecord, PayrollRow } from '@/lib/payrollRun';
import { PERIOD_KIND_LABEL, PeriodKind, periodFor, periodLabel, shiftPeriod } from '@/lib/periods';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Download, FileText, Loader2, Printer, Trash2 } from 'lucide-react';
import { LeaveRequest, PayrollPayment, TimeEntry } from '@/types/workforce';
import type { Holiday } from '@/lib/store';

const KIND_LABEL: Record<HourKind, string> = {
  ordinary: 'Ordinary hours', night: 'Night hours', holiday: 'Sunday / holiday hours', holidayNight: 'Night hours on a Sunday / holiday',
  otDay: 'Overtime, daytime', otNight: 'Overtime, night', otHolidayDay: 'Overtime, Sunday / holiday day', otHolidayNight: 'Overtime, Sunday / holiday night',
};
const ADJ_LABEL: Record<AdjustmentKind, string> = { commission: 'Commission', bonus: 'Bonus', reimbursement: 'Expense refund', deduction: 'Deduction' };

const cents = (n: number) => Math.round(n * 100) / 100;
/** The amount recorded when the period was marked paid no longer matches today's calculation. */
const amountChanged = (p: PayrollPayment, net: number, currency: string) => p.currency !== currency || Math.abs(p.amount - cents(net)) >= 0.01;

interface Props {
  employees: Employee[];
  currentEmployee?: Employee;
  isDirector: boolean;
  onOpenContract: (e: Employee) => void;
  /** change this number to make the panel reload (after a contract is saved, for example) */
  reloadKey?: number;
}

interface Data {
  contracts: ContractRecord[]; entries: TimeEntry[]; leaves: LeaveRequest[];
  adjustments: PayAdjustmentRecord[]; holidays: Holiday[]; timeZone: string; company: string;
}

export default function PayrollPanel({ employees, currentEmployee, isDirector, onOpenContract, reloadKey = 0 }: Props) {
  const [kind, setKind] = useState<PeriodKind>('month');
  const [period, setPeriod] = useState<Period>(() => periodFor('month', getToday()));
  const [data, setData] = useState<Data | null>(null);
  const [detail, setDetail] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [contracts, entries, leaves, adjustments, holidays, org, company] = await Promise.all([
      getContracts(), getTimeEntries(), getLeaveRequests(), getPayAdjustments(), getHolidays(), getOrgSettings(), getOrganizationName(),
    ]);
    setData({ contracts, entries, leaves, adjustments, holidays, timeZone: org?.timeZone ?? 'UTC', company: company ?? '' });
  }, []);
  useEffect(() => { load(); }, [load, reloadKey]);

  // payment status: only the director reads and changes it
  const [payments, setPayments] = useState<PayrollPayment[]>([]);
  const loadPayments = useCallback(async () => {
    setPayments(isDirector ? await getPayrollPayments(period.from, period.to) : []);
  }, [isDirector, period.from, period.to]);
  useEffect(() => { loadPayments(); }, [loadPayments, reloadKey]);
  const paymentFor = (employeeId: string) => payments.find(p => p.employeeId === employeeId && p.periodFrom === period.from && p.periodTo === period.to);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkDate, setBulkDate] = useState(getToday());
  const [bulkNote, setBulkNote] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const run = useMemo(() => data && runPayroll({
    employees, contracts: data.contracts, entries: data.entries, leaves: data.leaves, adjustments: data.adjustments,
    holidays: data.holidays.map(h => h.date), timeZone: data.timeZone, period,
  }), [data, employees, period]);

  const changeKind = (k: PeriodKind) => {
    setKind(k);
    setPeriod(k === 'custom' ? { ...period } : periodFor(k, getToday()));
  };
  const canEditAdjustments = (emp: Employee) => isDirector || emp.id !== currentEmployee?.id;

  const exportCSV = () => {
    if (!run) return;
    const head = ['Employee', 'Currency', 'Hours', 'Base', 'Surcharges', 'Overtime', 'Paid leave', 'Unpaid deduction', 'Commissions', 'Refunds', 'Deductions', 'Total', 'Withheld', 'Net', 'Company contributions', 'Company cost', 'Warnings'];
    const lines = run.rows.map(r => r.result
      ? [r.employee.name, r.result.currency, r.result.totalHours, r.result.pay.base, r.result.pay.surcharges, r.result.pay.overtime, r.result.pay.paidLeave,
        r.result.pay.unpaidDeduction, r.result.pay.commissions, r.result.pay.reimbursements, r.result.pay.deductions, r.result.gross,
        r.result.withheld, r.result.net, r.result.employerContributions, r.result.employerCost, r.result.warnings.join(' | ')]
      : [r.employee.name, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'No contract']);
    const csv = toCsv([head, ...lines]);
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: `payroll-${period.from}_${period.to}.csv`,
    });
    a.click();
  };

  const detailRow = run?.rows.find(r => r.employee.id === detail);
  const unpaidRows = isDirector && run ? run.rows.filter(r => r.result && !paymentFor(r.employee.id)) : [];

  const markAll = async () => {
    setBulkBusy(true); setBulkError(null);
    try {
      await markPayrollPaid(unpaidRows.map(r => ({
        employeeId: r.employee.id, periodFrom: period.from, periodTo: period.to,
        currency: r.result!.currency, amount: r.result!.net, paidOn: bulkDate, note: bulkNote,
      })));
      setBulkOpen(false); setBulkNote('');
      await loadPayments();
    } catch {
      setBulkError('Could not save the payments. Nothing was marked. / No se pudieron guardar los pagos. No se marcó nada.');
    } finally { setBulkBusy(false); }
  };

  return (
    <div className="stat-card space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold flex items-center gap-2"><FileText className="h-4 w-4 text-primary" /> Payroll</h3>
        <div className="sm:ml-auto flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Select value={kind} onValueChange={v => changeKind(v as PeriodKind)}>
            <SelectTrigger className="h-8 w-44 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(PERIOD_KIND_LABEL) as PeriodKind[]).map(k => <SelectItem key={k} value={k}>{PERIOD_KIND_LABEL[k]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" className="h-8 w-8 p-0" aria-label="Previous period" onClick={() => setPeriod(shiftPeriod(kind, period, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-sm font-medium flex-1 sm:flex-none sm:min-w-[11rem] text-center">{periodLabel(period)}</span>
          <Button size="sm" variant="outline" className="h-8 w-8 p-0" aria-label="Next period" onClick={() => setPeriod(shiftPeriod(kind, period, 1))}><ChevronRight className="h-4 w-4" /></Button>
          <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={exportCSV} disabled={!run}><Download className="h-3.5 w-3.5" /> CSV</Button>
          {isDirector && (
            <Button size="sm" className="h-8 gap-1 text-xs" disabled={unpaidRows.length === 0} onClick={() => { setBulkError(null); setBulkOpen(true); }}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Mark all as paid / Marcar todos como pagados
            </Button>
          )}
        </div>
      </div>

      <AlertDialog open={bulkOpen} onOpenChange={o => !bulkBusy && setBulkOpen(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark all as paid? / ¿Marcar todos como pagados?</AlertDialogTitle>
            <AlertDialogDescription>
              {unpaidRows.length} {unpaidRows.length === 1 ? 'person' : 'people'} will be marked as paid for {periodLabel(period)}, and each one will get a notification.
              {' '}Se {unpaidRows.length === 1 ? 'marcará 1 persona' : `marcarán ${unpaidRows.length} personas`} como pagadas y cada una recibirá un aviso.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <div className="max-h-40 overflow-y-auto rounded-lg border border-border/60 divide-y divide-border/60 text-sm">
              {unpaidRows.map(r => (
                <div key={r.employee.id} className="flex justify-between px-3 py-1.5"><span>{r.employee.name}</span><span className="font-mono">{formatMoney(r.result!.net, r.result!.currency)}</span></div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label className="text-xs">Paid on / Pagado el</Label><Input type="date" className="h-8" value={bulkDate} onChange={e => e.target.value && setBulkDate(e.target.value)} /></div>
              <div><Label className="text-xs">Note / Nota</Label><Input className="h-8" maxLength={500} value={bulkNote} onChange={e => setBulkNote(e.target.value)} placeholder="Optional / Opcional" /></div>
            </div>
            {bulkError && <p className="text-xs text-destructive">{bulkError}</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkBusy}>Cancel / Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={bulkBusy} onClick={e => { e.preventDefault(); markAll(); }}>
              {bulkBusy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} Mark paid and notify / Marcar y avisar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {kind === 'custom' && (
        <div className="flex flex-wrap items-center gap-2">
          <Label className="text-xs">From</Label>
          <Input type="date" className="h-8 w-36" value={period.from} onChange={e => e.target.value && setPeriod(p => ({ ...p, from: e.target.value, to: p.to < e.target.value ? e.target.value : p.to }))} />
          <Label className="text-xs">To</Label>
          <Input type="date" className="h-8 w-36" value={period.to} min={period.from} onChange={e => e.target.value && setPeriod(p => ({ ...p, to: e.target.value }))} />
        </div>
      )}

      {!run || !data ? (
        <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          {run.totals.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {run.totals.map(t => (
                <div key={t.currency} className="rounded-2xl border border-border/70 bg-background/60 px-4 py-3">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Total {t.currency}</p>
                  <p className="display-num text-3xl font-semibold text-primary">{formatMoney(t.gross, t.currency)}</p>
                  <p className="text-xs text-muted-foreground">{t.people} {t.people === 1 ? 'person' : 'people'} · {t.hours} h</p>
                  {(t.net !== t.gross || t.employerCost !== t.gross) && (
                    <p className="text-xs text-muted-foreground">Net to people {formatMoney(t.net, t.currency)} · company cost {formatMoney(t.employerCost, t.currency)}</p>
                  )}
                </div>
              ))}
            </div>
          )}
          {run.totals.length > 1 && <p className="text-xs text-muted-foreground">Different currencies are never added together.</p>}

          {run.withoutContract.length > 0 && (
            <div className="rounded-lg border border-secondary/50 bg-accent/50 p-3 text-sm">
              <p className="font-medium flex items-center gap-1.5"><AlertTriangle className="h-4 w-4 text-warning" /> {run.withoutContract.length} without a contract: not included in the payroll</p>
              <div className="flex flex-wrap gap-2 mt-2">
                {run.withoutContract.map(e => (
                  <Button key={e.id} size="sm" variant="outline" className="h-7 text-xs" onClick={() => onOpenContract(e)}>{e.name}: set up contract</Button>
                ))}
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-border/60">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  {['Person', 'Hours', 'Base', 'Extras', 'Time off', 'Commissions', 'Total', 'Net', ...(isDirector ? ['Status / Estado'] : [])].map(h => (
                    <TableHead key={h} className={`font-semibold text-xs ${h === 'Person' ? '' : 'text-right'}`}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {run.rows.filter(r => r.result).map(r => {
                  const res = r.result!;
                  const m = (n: number) => formatMoney(n, res.currency);
                  return (
                    <TableRow key={r.employee.id} className="cursor-pointer hover:bg-muted/30" onClick={() => setDetail(r.employee.id)}>
                      <TableCell className="font-medium text-sm">
                        {r.employee.name}
                        {res.warnings.length > 0 && <AlertTriangle className="inline h-3.5 w-3.5 ml-1.5 text-warning" aria-label="Has warnings" />}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">{res.totalHours}</TableCell>
                      <TableCell className="text-right font-mono text-sm">{m(res.pay.base)}</TableCell>
                      <TableCell className="text-right font-mono text-sm">{m(res.pay.surcharges + res.pay.overtime)}</TableCell>
                      <TableCell className="text-right font-mono text-sm">{m(res.pay.paidLeave - res.pay.unpaidDeduction)}</TableCell>
                      <TableCell className="text-right font-mono text-sm">{m(res.pay.commissions + res.pay.reimbursements - res.pay.deductions)}</TableCell>
                      <TableCell className="text-right font-mono text-sm">{m(res.gross)}</TableCell>
                      <TableCell className="text-right font-bold text-primary">{m(res.net)}</TableCell>
                      {isDirector && <TableCell className="text-right"><PaymentStatus payment={paymentFor(r.employee.id)} net={res.net} currency={res.currency} /></TableCell>}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground">
            Estimate before taxes and legal deductions, calculated only from each person's contract. Hours are read in the company time zone ({data.timeZone}).
          </p>
        </>
      )}

      {detailRow && data && (
        <PersonDialog
          row={detailRow} period={period} company={data.company} adjustments={data.adjustments.filter(a => a.employeeId === detailRow.employee.id)}
          canEdit={canEditAdjustments(detailRow.employee)} onClose={() => setDetail(null)}
          onOpenContract={() => { setDetail(null); onOpenContract(detailRow.employee); }} onChanged={load}
          isDirector={isDirector} payment={paymentFor(detailRow.employee.id)} onPaymentChanged={loadPayments}
        />
      )}
    </div>
  );
}

function PaymentStatus({ payment, net, currency }: { payment?: PayrollPayment; net: number; currency: string }) {
  if (!payment) return <span className="text-xs text-muted-foreground whitespace-nowrap">Unpaid / Sin pagar</span>;
  const changed = amountChanged(payment, net, currency);
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-success whitespace-nowrap">
      <CheckCircle2 className="h-3.5 w-3.5" /> Paid / Pagado {payment.paidOn}
      {changed && (
        <span title={`Amount changed since marked paid: was ${formatMoney(payment.amount, payment.currency)}, now ${formatMoney(net, currency)} / El monto cambió después de marcarlo`}>
          <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-label="Amount changed since marked paid / El monto cambió después de marcarlo" />
        </span>
      )}
    </span>
  );
}

/** Director only: mark this person's period as paid, or undo it. */
function PaymentSection({ row, period, payment, onChanged }: {
  row: PayrollRow; period: Period; payment?: PayrollPayment; onChanged: () => void | Promise<void>;
}) {
  const res = row.result!;
  const [paidOn, setPaidOn] = useState(getToday());
  const [note, setNote] = useState('');
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mark = async () => {
    setBusy(true); setError(null);
    try {
      await markPayrollPaid([{ employeeId: row.employee.id, periodFrom: period.from, periodTo: period.to, currency: res.currency, amount: res.net, paidOn, note }]);
      setNote(''); await onChanged();
    } catch { setError('Could not save it. / No se pudo guardar.'); } finally { setBusy(false); }
  };
  const undo = async () => {
    setBusy(true); setError(null);
    try { await unmarkPayrollPaid(payment!.id); setConfirmUndo(false); await onChanged(); }
    catch { setError('Could not undo it. / No se pudo deshacer.'); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border/60 p-3">
      <p className="text-sm font-semibold">Payment / Pago</p>
      {payment ? (
        <>
          <p className="text-sm flex items-center gap-1.5 text-success"><CheckCircle2 className="h-4 w-4" /> Paid on / Pagado el {payment.paidOn} · {formatMoney(payment.amount, payment.currency)}</p>
          {payment.note && <p className="text-xs text-muted-foreground">{payment.note}</p>}
          {amountChanged(payment, res.net, res.currency) && (
            <p className="text-xs flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 text-warning shrink-0 mt-0.5" />
              Amount changed since it was marked paid: was {formatMoney(payment.amount, payment.currency)}, now {formatMoney(res.net, res.currency)}.
              {' '}El monto cambió después de marcarlo como pagado.</p>
          )}
          {confirmUndo ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs">The person will get a correction notice. / La persona recibirá un aviso de corrección.</span>
              <Button size="sm" variant="outline" className="h-8 border-destructive/30 text-destructive hover:bg-destructive/10" disabled={busy} onClick={undo}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} Yes, mark as not paid / Sí, marcar sin pagar
              </Button>
              <Button size="sm" variant="ghost" className="h-8" disabled={busy} onClick={() => setConfirmUndo(false)}>Cancel / Cancelar</Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" className="h-8" onClick={() => setConfirmUndo(true)}>Mark as not paid / Marcar como no pagado</Button>
          )}
        </>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
          <div><Label className="text-xs">Paid on / Pagado el</Label><Input type="date" className="h-8" value={paidOn} onChange={e => e.target.value && setPaidOn(e.target.value)} /></div>
          <div><Label className="text-xs">Note / Nota</Label><Input className="h-8" maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional / Opcional" /></div>
          <Button size="sm" className="h-8 gap-1" disabled={busy} onClick={mark}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Mark as paid / Marcar pagado
          </Button>
        </div>
      )}
      {!payment && <p className="text-xs text-muted-foreground">Records {formatMoney(res.net, res.currency)} and notifies the person. / Registra el monto y avisa a la persona.</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function PersonDialog({ row, period, company, adjustments, canEdit, onClose, onOpenContract, onChanged, isDirector, payment, onPaymentChanged }: {
  row: PayrollRow; period: Period; company: string; adjustments: PayAdjustmentRecord[]; canEdit: boolean;
  onClose: () => void; onOpenContract: () => void; onChanged: () => void | Promise<void>;
  isDirector: boolean; payment?: PayrollPayment; onPaymentChanged: () => void | Promise<void>;
}) {
  const res = row.result!;
  const m = (n: number) => formatMoney(n, res.currency);
  const today = getToday();
  const [kind, setKind] = useState<AdjustmentKind>('commission');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today < period.from ? period.from : today > period.to ? period.to : today);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const inPeriod = adjustments.filter(a => a.date >= period.from && a.date <= period.to);
  const [toDelete, setToDelete] = useState<(typeof inPeriod)[number] | null>(null);

  const add = async () => {
    const n = parseFloat(amount);
    if (!(n > 0)) { setError('Enter an amount greater than zero.'); return; }
    setBusy(true); setError(null);
    try { await addPayAdjustment(row.employee.id, { date, kind, amount: n, note }); setAmount(''); setNote(''); await onChanged(); }
    catch { setError('Could not save it. Check the values and try again.'); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    setBusy(true); setError(null);
    try { await deletePayAdjustment(id); await onChanged(); } catch { setError('Could not delete it.'); } finally { setBusy(false); }
  };

  const lines: [string, number, string?][] = [
    ['Base pay', res.pay.base],
    ['Night and holiday surcharges', res.pay.surcharges],
    ['Overtime', res.pay.overtime],
    ['Paid time off (hourly pay)', res.pay.paidLeave],
    ['Unpaid time off', -res.pay.unpaidDeduction],
    ['Commissions and bonuses', res.pay.commissions],
    ['Expense refunds', res.pay.reimbursements],
    ['Deductions', -res.pay.deductions],
  ];

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row.employee.name} · {periodLabel(period)}</DialogTitle></DialogHeader>
        <div className="space-y-5">
          <div className="rounded-xl border border-border/60 divide-y divide-border/60">
            {lines.filter(l => l[1] !== 0 || l[0] === 'Base pay').map(([label, v]) => (
              <div key={label} className="flex justify-between px-4 py-2 text-sm"><span>{label}</span><span className="font-mono">{m(v)}</span></div>
            ))}
            <div className="flex justify-between px-4 py-3 bg-muted/40"><span className="font-semibold">Total before deductions</span><span className="font-mono font-semibold">{m(res.gross)}</span></div>
            {res.deductionLines.filter(l => l.kind === 'deduction').map(l => (
              <div key={l.name} className="flex justify-between px-4 py-2 text-sm"><span>{l.name} (withheld)</span><span className="font-mono text-destructive">−{m(l.amount)}</span></div>
            ))}
            <div className="flex justify-between px-4 py-3 bg-primary/5"><span className="font-semibold">Net pay</span><span className="text-lg font-bold text-primary">{m(res.net)}</span></div>
          </div>
          {res.deductionLines.some(l => l.kind === 'employer') && (
            <div className="rounded-xl border border-border/60 divide-y divide-border/60 text-sm">
              {res.deductionLines.filter(l => l.kind === 'employer').map(l => (
                <div key={l.name} className="flex justify-between px-4 py-2"><span>{l.name} (paid by the company)</span><span className="font-mono">{m(l.amount)}</span></div>
              ))}
              <div className="flex justify-between px-4 py-2 font-semibold"><span>Total cost for the company</span><span className="font-mono">{m(res.employerCost)}</span></div>
            </div>
          )}

          <div>
            <p className="text-sm font-semibold mb-1">Hours worked: {res.totalHours}</p>
            <div className="text-xs text-muted-foreground grid grid-cols-1 sm:grid-cols-2 gap-x-6">
              {(Object.keys(res.hours) as HourKind[]).filter(k => res.hours[k] > 0).map(k => (
                <div key={k} className="flex justify-between"><span>{KIND_LABEL[k]}</span><span className="font-mono">{res.hours[k]}</span></div>
              ))}
              {res.totalHours === 0 && <span>No hours recorded in this period.</span>}
            </div>
          </div>

          {res.warnings.length > 0 && (
            <div className="rounded-lg border border-secondary/50 bg-accent/50 p-3 space-y-1">
              {res.warnings.map(w => <p key={w} className="text-xs flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 text-warning shrink-0 mt-0.5" />{w}</p>)}
            </div>
          )}

          <div className="space-y-2">
            <p className="text-sm font-semibold">Commissions, bonuses, refunds and deductions in this period</p>
            {inPeriod.length === 0 && <p className="text-xs text-muted-foreground">None yet.</p>}
            {inPeriod.map(a => (
              <div key={a.id} className="flex items-center gap-2 text-sm rounded-lg border border-border/60 px-3 py-1.5">
                <span className="font-medium">{ADJ_LABEL[a.kind]}</span>
                <span className="font-mono">{a.kind === 'deduction' ? '−' : '+'}{m(a.amount)}</span>
                <span className="text-xs text-muted-foreground">{a.date}{a.note ? ` · ${a.note}` : ''}</span>
                {canEdit && (
                  <Button size="sm" variant="ghost" className="ml-auto h-7 w-7 p-0 text-destructive" aria-label="Delete" disabled={busy} onClick={() => setToDelete(a)}><Trash2 className="h-3.5 w-3.5" /></Button>
                )}
              </div>
            ))}
            {canEdit && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end pt-1">
                <div>
                  <Label className="text-xs">Type</Label>
                  <Select value={kind} onValueChange={v => setKind(v as AdjustmentKind)}>
                    <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                    <SelectContent>{(Object.keys(ADJ_LABEL) as AdjustmentKind[]).map(k => <SelectItem key={k} value={k}>{ADJ_LABEL[k]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label className="text-xs">Amount ({res.currency})</Label><Input className="h-8" type="number" min="0" step="any" value={amount} onChange={e => setAmount(e.target.value)} /></div>
                <div><Label className="text-xs">Date</Label><Input className="h-8" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
                <div><Label className="text-xs">Note</Label><Input className="h-8" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="Optional" /></div>
                <Button size="sm" className="h-8" onClick={add} disabled={busy}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} Add</Button>
              </div>
            )}
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>

          {isDirector && <PaymentSection row={row} period={period} payment={payment} onChanged={onPaymentChanged} />}

          {blocked && <p className="text-xs text-destructive">Your browser blocked the print window. Allow pop-ups for this site and try again.</p>}
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={onOpenContract}>View contract</Button>
              <Button variant="outline" size="sm" className="gap-1" onClick={() => setBlocked(!printHtml(buildPayslipHtml({ company, employee: row.employee, period, result: res })))}>
                <Printer className="h-3.5 w-3.5" /> Print payslip
              </Button>
            </div>
            <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
          </div>
        </div>
        <ConfirmDeleteDialog
          title="Delete this line? / ¿Borrar esta línea?"
          item={toDelete && `${ADJ_LABEL[toDelete.kind]} ${toDelete.kind === 'deduction' ? '−' : '+'}${m(toDelete.amount)} · ${toDelete.date}${toDelete.note ? ` · ${toDelete.note}` : ''}`}
          onConfirm={() => remove(toDelete!.id)}
          onClose={() => setToDelete(null)} />
      </DialogContent>
    </Dialog>
  );
}
