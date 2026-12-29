import { Employee } from '@/types/workforce';
import { ContractRecord, HourKind, PayrollResult, Period, Weekday } from '@/types/contract';
import { formatMoney } from '@/lib/payrollRun';
import { periodLabel } from '@/lib/periods';
import { weeklyHours } from '@/lib/payrollEngine';
import { currentLocale, tr, type MessageKey } from '@/i18n';
import { formatDate } from '@/lib/calculations';
import { relationshipName } from '@/i18n/labels';

/** Escape anything that comes from people (names, notes...) before it goes into generated HTML. */
export const esc = (v: unknown): string =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const STYLE = `
  @page { size: letter; margin: 0.6in; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #1c2430; font-size: 12.5px; line-height: 1.45; margin: 0; }
  h1 { font-size: 20px; margin: 0 0 2px; color: #0f3d7a; }
  h2 { font-size: 13px; margin: 18px 0 6px; color: #0f3d7a; text-transform: uppercase; letter-spacing: .04em; }
  .muted { color: #4a5566; font-size: 12px; }
  .head { display: flex; justify-content: space-between; border-bottom: 3px solid #0f3d7a; padding-bottom: 8px; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 5px 8px; border-bottom: 1px solid #d5dbe5; text-align: left; vertical-align: top; }
  td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.total td { font-weight: 700; background: #f3f5f9; border-top: 2px solid #0f3d7a; }
  tr.net td { font-weight: 700; font-size: 15px; background: #e8f0fb; border-top: 2px solid #0f3d7a; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; }
  .note { margin-top: 22px; font-size: 11.5px; color: #4a5566; border-top: 1px solid #d5dbe5; padding-top: 8px; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 56px; }
  .sign div { border-top: 1px solid #1c2430; padding-top: 4px; font-size: 12px; }
`;

const page = (title: string, body: string) =>
  `<!doctype html><html lang="${tr('doc.lang')}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`;

const hourKindLabel = (k: HourKind) => tr(`hk.${k}` as MessageKey);
const today = () => new Date().toISOString().slice(0, 10);

export interface PayslipInput { company: string; employee: Employee; period: Period; result: PayrollResult; generatedOn?: string }

/** Printable payslip (estimate) for one person and period. */
export function buildPayslipHtml({ company, employee, period, result, generatedOn }: PayslipInput): string {
  const m = (n: number) => esc(formatMoney(n, result.currency));
  const row = (label: string, amount: number, cls = '') => `<tr class="${cls}"><td>${esc(label)}</td><td class="n">${m(amount)}</td></tr>`;
  const p = result.pay;

  const earnings = [
    [tr('doc.base'), p.base], [tr('doc.surcharges'), p.surcharges], [tr('doc.overtime'), p.overtime],
    [tr('doc.paidLeave'), p.paidLeave], [tr('doc.commissions'), p.commissions], [tr('doc.refunds'), p.reimbursements],
  ] as [string, number][];
  const lessLines = [[tr('doc.unpaid'), p.unpaidDeduction], [tr('doc.deductions'), p.deductions]] as [string, number][];
  const withheld = result.deductionLines.filter(l => l.kind === 'deduction' && l.amount > 0);
  const employer = result.deductionLines.filter(l => l.kind === 'employer' && l.amount > 0);
  const hours = (Object.keys(result.hours) as HourKind[]).filter(k => result.hours[k] > 0);

  const body = `
    <div class="head">
      <div><h1>${esc(tr('doc.payslip'))}</h1><div class="muted">${esc(company)}</div></div>
      <div class="muted" style="text-align:right">${esc(periodLabel(period))}<br>${esc(result.currency)}</div>
    </div>
    <div class="grid">
      <div><strong>${esc(employee.name)}</strong><div class="muted">${esc(employee.email)}</div></div>
      <div class="muted" style="text-align:right">${esc(employee.department || '')}</div>
    </div>

    ${hours.length ? `<h2>${esc(tr('doc.hoursWorked', { hours: result.totalHours }))}</h2>
    <table>${hours.map(k => `<tr><td>${esc(hourKindLabel(k))}</td><td class="n">${result.hours[k]}</td></tr>`).join('')}</table>` : ''}

    <h2>${esc(tr('doc.earnings'))}</h2>
    <table>
      ${earnings.filter(([, v]) => v !== 0).map(([l, v]) => row(l, v)).join('') || row(tr('doc.base'), 0)}
      ${lessLines.filter(([, v]) => v !== 0).map(([l, v]) => row(l, -v)).join('')}
      ${row(tr('doc.beforeDeductions'), result.gross, 'total')}
    </table>

    ${withheld.length ? `<h2>${esc(tr('doc.withheld'))}</h2>
    <table>${withheld.map(l => row(l.name, -l.amount)).join('')}</table>` : ''}

    <table style="margin-top:14px">${row(tr('doc.net'), result.net, 'net')}</table>

    ${employer.length ? `<h2>${esc(tr('doc.employer'))}</h2>
    <table>${employer.map(l => row(l.name, l.amount)).join('')}</table>` : ''}

    ${result.warnings.length ? `<div class="note"><strong>${esc(tr('doc.notes'))}</strong> ${result.warnings.map(esc).join(' · ')}</div>` : ''}
    <div class="note">${esc(tr('doc.payslipNote', { date: formatDate(generatedOn ?? today()) }))}</div>`;
  return page(tr('doc.payslipTitle', { name: employee.name, period: periodLabel(period) }), body);
}

/** Full weekday name in the interface language (2026-01-04 was a Sunday). */
const dayName = (d: Weekday) =>
  new Intl.DateTimeFormat(currentLocale(), { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 4 + d)));
const SURCHARGE_KEYS = ['night', 'holiday', 'holidayNight', 'otDay', 'otNight', 'otHolidayDay', 'otHolidayNight'];
const surchargeName = (k: string) => (SURCHARGE_KEYS.includes(k) ? tr(`ct.sur.${k}` as MessageKey) : k);

/** Printable summary of the terms of one contract version, with signature lines. It is not a legal contract. */
export function buildContractSummaryHtml(args: { company: string; employee: Employee; contract: ContractRecord; generatedOn?: string }): string {
  const { company, employee, contract: c, generatedOn } = args;
  const m = (n: number) => esc(formatMoney(n, c.currency));
  const rowKV = (k: string, v: string) => `<tr><td style="width:46%">${esc(k)}</td><td>${v}</td></tr>`;
  const sur = Object.entries(c.surcharges).filter(([, v]) => v > 0);
  const order: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

  const body = `
    <div class="head">
      <div><h1>${esc(tr('doc.contract'))}</h1><div class="muted">${esc(company)}</div></div>
      <div class="muted" style="text-align:right">${esc(tr('doc.from', { date: formatDate(c.effectiveFrom) }))}${c.endDate ? `<br>${esc(tr('doc.to', { date: formatDate(c.endDate) }))}` : ''}</div>
    </div>
    <div class="grid"><div><strong>${esc(employee.name)}</strong><div class="muted">${esc(employee.email)}</div></div>
      <div class="muted" style="text-align:right">${esc(relationshipName(c.relationship))}${c.contractType ? ' · ' + esc(c.contractType) : ''}</div></div>

    <h2>${esc(tr('doc.pay'))}</h2>
    <table>
      ${rowKV(tr('doc.payType'), c.payType === 'hourly' ? esc(tr('doc.byHour', { amount: formatMoney(c.amount, c.currency) })) : esc(tr('doc.fixed', { amount: formatMoney(c.amount, c.currency), period: tr(`ct.every.${c.payPeriod}` as MessageKey) })))}
      ${rowKV(tr('doc.currency'), esc(c.currency))}
      ${rowKV(tr('doc.clocks'), esc(c.tracksTime ? tr('common.yes') : tr('common.no')))}
    </table>

    <h2>${esc(tr('doc.agreed', { hours: weeklyHours(c) }))}</h2>
    <table>${order.map(d => `<tr><td>${esc(dayName(d))}</td><td class="n">${c.schedule[d]}</td></tr>`).join('')}
      ${c.maxDailyHours !== undefined ? rowKV(tr('doc.maxDay'), String(c.maxDailyHours)) : ''}</table>

    <h2>${esc(tr('doc.timeOff'))}</h2>
    <table>
      ${rowKV(tr('doc.vac'), String(c.vacationDaysPerMonth))}
      ${rowKV(tr('doc.pto'), String(c.ptoHoursPerYear))}
    </table>

    ${(sur.length || c.overtimeEligible) ? `<h2>${esc(tr('doc.surTitle'))}</h2>
    <table>
      ${sur.map(([k, v]) => rowKV(surchargeName(k), `+${esc(v)} %`)).join('')}
      ${rowKV(tr('doc.nightHours'), `${esc(c.nightStart)} – ${esc(c.nightEnd)}`)}
      ${rowKV(tr('doc.overtime'), esc(c.overtimeEligible ? tr('common.yes') : tr('common.no')))}
    </table>` : ''}

    ${(c.deductionLines?.length ?? 0) > 0 ? `<h2>${esc(tr('doc.dedTitle'))}</h2>
    <table>${c.deductionLines!.map(l => rowKV(l.name, `${l.mode === 'percent' ? esc(l.value) + ' %' : esc(tr('doc.perMonth', { amount: formatMoney(l.value, c.currency) }))} · ${esc(l.kind === 'deduction' ? tr('doc.withheldShort') : tr('doc.companyShort'))} · ${esc(l.basis === 'gross' ? tr('doc.allPay') : tr('doc.basePay'))}`)).join('')}</table>` : ''}

    ${c.note ? `<h2>${esc(tr('doc.note'))}</h2><div>${esc(c.note)}</div>` : ''}

    <div class="sign"><div>${esc(company)}</div><div>${esc(employee.name)}</div></div>
    <div class="note">${esc(tr('doc.contractNote', { date: formatDate(generatedOn ?? today()) }))}</div>`;
  return page(tr('doc.contractTitle', { name: employee.name, date: c.effectiveFrom }), body);
}

/** Opens the document in a new window and starts the print dialog (the person can choose "Save as PDF"). Returns false if the browser blocked the window. */
export function printHtml(html: string): boolean {
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch { /* the person can print from the window */ } }, 300);
  return true;
}
