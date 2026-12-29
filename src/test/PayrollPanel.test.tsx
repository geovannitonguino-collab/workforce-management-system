import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { Employee, TimeEntry } from '@/types/workforce';
import { ContractRecord } from '@/types/contract';
import { blankContract } from '@/lib/contractDefaults';
import type { PayAdjustmentRecord } from '@/lib/payrollRun';

class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);
Element.prototype.releasePointerCapture = vi.fn();

// "today" is fixed so the default period (this month) is predictable
vi.mock('@/lib/calculations', async (orig) => ({ ...(await orig<typeof import('@/lib/calculations')>()), getToday: () => '2026-10-15' }));

const contracts: ContractRecord[] = [];
const entries: TimeEntry[] = [];
const adjustments: PayAdjustmentRecord[] = [];
const addPayAdjustment = vi.fn(async (employeeId: string, a: { date: string; kind: string; amount: number; note?: string }) => {
  adjustments.push({ id: 'a' + adjustments.length, employeeId, date: a.date, kind: a.kind as PayAdjustmentRecord['kind'], amount: a.amount, note: a.note });
});
const deletePayAdjustment = vi.fn(async (id: string) => { const i = adjustments.findIndex(a => a.id === id); if (i >= 0) adjustments.splice(i, 1); });

vi.mock('@/lib/store', () => ({
  getContracts: vi.fn(async () => [...contracts]),
  getTimeEntries: vi.fn(async () => [...entries]),
  getLeaveRequests: vi.fn(async () => []),
  getPayAdjustments: vi.fn(async () => [...adjustments]),
  getHolidays: vi.fn(async () => []),
  getOrgSettings: vi.fn(async () => ({ timeZone: 'America/Bogota' })),
  getOrganizationName: vi.fn(async () => 'Acme SAS'),
  addPayAdjustment: (...a: Parameters<typeof addPayAdjustment>) => addPayAdjustment(...a),
  deletePayAdjustment: (...a: Parameters<typeof deletePayAdjustment>) => deletePayAdjustment(...a),
  getPayrollPayments: vi.fn(async () => []),
  markPayrollPaid: vi.fn(async () => undefined),
  unmarkPayrollPaid: vi.fn(async () => undefined),
}));

import PayrollPanel from '@/components/PayrollPanel';
import { setLang, translate, type Lang } from '@/i18n';
import { formatDate } from '@/lib/calculations';
import { formatMoney } from '@/lib/payrollRun';
import { periodLabel } from '@/lib/periods';

// every check runs with the interface in English and in Spanish
let lang: Lang = 'en';
const tx = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(lang, k, v);

const person = (id: string, name: string): Employee => ({
  id, name, email: id + '@x.com', role: 'employee', hourlyRate: 0, vacationAccrualRate: 0, paidPtoLimitHours: 0, hireDate: '2026-01-01', department: '',
});
const contract = (employeeId: string, over: Partial<ContractRecord>): ContractRecord => ({
  ...blankContract('contractor', '2026-01-01', 'USD'), id: 'c-' + employeeId, employeeId, tracksTime: true, createdAt: '', ...over,
});

let root: Root | null = null;
let host: HTMLElement | null = null;
async function mount(ui: React.ReactElement) {
  host = document.createElement('div'); document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(ui); });
}
const tick = (ms = 20) => act(async () => { await new Promise(r => setTimeout(r, ms)); });
async function waitFor(check: () => void, timeout = 3000) {
  const start = Date.now();
  for (;;) { try { check(); return; } catch (e) { if (Date.now() - start > timeout) throw e; await tick(); } }
}
const findText = (t: string) => {
  const all = Array.from(document.body.querySelectorAll('*')) as HTMLElement[];
  return all.find(e => (e.textContent ?? '').includes(t) && !Array.from(e.children).some(c => (c.textContent ?? '').includes(t)));
};
const hasText = (t: string) => { if (!findText(t)) throw new Error('text not found: ' + t); };
const click = (el: HTMLElement | undefined) => act(async () => { el!.click(); });
const clickText = (t: string) => click(findText(t));
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const employees = [person('a', 'Ana Fixed'), person('b', 'Beto Hourly'), person('c', 'Caro NoContract')];
const props = { employees, isDirector: true, onOpenContract: vi.fn(), currentEmployee: person('dir', 'Boss') };

beforeEach(() => {
  setLang(lang);
  contracts.length = 0; entries.length = 0; adjustments.length = 0; addPayAdjustment.mockClear(); deletePayAdjustment.mockClear(); props.onOpenContract.mockClear();
  contracts.push(contract('a', { payType: 'fixed', payPeriod: 'monthly', amount: 3000, currency: 'USD' }));
  contracts.push(contract('b', { payType: 'hourly', amount: 20000, currency: 'COP' }));
  entries.push(
    { id: '1', employeeId: 'b', action: 'clock_in', timestamp: '2026-10-06T14:00:00Z', date: '2026-10-06' },
    { id: '2', employeeId: 'b', action: 'clock_out', timestamp: '2026-10-06T22:00:00Z', date: '2026-10-06' },
  );
});
afterEach(async () => { await act(async () => { root?.unmount(); }); host?.remove(); document.body.innerHTML = ''; root = null; host = null; });

describe.each(['en', 'es'] as const)('PayrollPanel (%s)', (l) => {
  beforeAll(() => { lang = l; });
  it('shows each person in their own currency, the totals per currency, and who has no contract', async () => {
    await mount(<PayrollPanel {...props} />);
    await waitFor(() => hasText('Ana Fixed'));
    hasText('Beto Hourly');
    hasText(tx('pay.total', { currency: 'USD' }));
    hasText(tx('pay.total', { currency: 'COP' }));
    hasText(tx('pay.noMix'));
    hasText(formatMoney(3000, 'USD'));
    hasText('COP');
    hasText(tx('pay.withoutContract', { n: 1 }));
    hasText(tx('pay.setUp', { name: 'Caro NoContract' }));
    hasText(periodLabel({ from: '2026-10-01', to: '2026-10-31' }));
  });

  it('moves to the previous period and recalculates (September has no hours for Beto)', async () => {
    await mount(<PayrollPanel {...props} />);
    await waitFor(() => hasText(tx('pay.total', { currency: 'COP' })));
    await click(document.querySelector(`button[aria-label="${tx('pay.prev')}"]`) as HTMLElement);
    await waitFor(() => hasText(periodLabel({ from: '2026-09-01', to: '2026-09-30' })));
    expect(findText(tx('pay.total', { currency: 'COP' }))?.parentElement?.textContent).toContain('0 h');
  });

  it('opens the contract form for a person without a contract', async () => {
    await mount(<PayrollPanel {...props} />);
    await waitFor(() => hasText(tx('pay.setUp', { name: 'Caro NoContract' })));
    await clickText(tx('pay.setUp', { name: 'Caro NoContract' }));
    expect(props.onOpenContract).toHaveBeenCalledWith(employees[2]);
  });

  it('adds a commission from the person detail and sends the right values', async () => {
    await mount(<PayrollPanel {...props} />);
    await waitFor(() => hasText('Ana Fixed'));
    await clickText('Ana Fixed');
    await waitFor(() => hasText(tx('pay.adjTitle')));
    const amount = document.querySelector('input[type="number"]') as HTMLInputElement;
    await type(amount, '500');
    await click([...document.body.querySelectorAll('button')].find(b => b.textContent?.trim() === tx('common.add')));
    await waitFor(() => expect(addPayAdjustment).toHaveBeenCalledTimes(1));
    const [id, body] = addPayAdjustment.mock.calls[0] as unknown as [string, { kind: string; amount: number; date: string }];
    expect(id).toBe('a');
    expect(body.kind).toBe('commission');
    expect(body.amount).toBe(500);
    expect(body.date >= '2026-10-01' && body.date <= '2026-10-31').toBe(true);
    // the new line is part of the total: 3000 base + 500
    await waitFor(() => hasText(formatMoney(3500, 'USD')));
  });

  it('deleting a commission line asks first: cancel keeps it, Delete removes it', async () => {
    adjustments.push({ id: 'x1', employeeId: 'a', date: '2026-10-15', kind: 'commission', amount: 500, note: 'Q3' });
    await mount(<PayrollPanel {...props} />);
    await waitFor(() => hasText('Ana Fixed'));
    await clickText('Ana Fixed');
    await waitFor(() => hasText(`${formatDate('2026-10-15')} · Q3`));
    const trash = () => document.body.querySelector(`button[aria-label="${tx('common.delete')}"]`) as HTMLElement;
    const btn = (t: string) => [...document.body.querySelectorAll('button')].find(b => b.textContent === t) as HTMLElement;
    await click(trash());
    await waitFor(() => hasText(tx('pay.deleteLine')));
    expect(document.querySelector('[role="alertdialog"]')!.textContent).toContain(`${formatDate('2026-10-15')} · Q3`);
    await click(btn(tx('common.cancel')));
    await waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
    expect(deletePayAdjustment).not.toHaveBeenCalled();
    await click(trash());
    await waitFor(() => hasText(tx('pay.deleteLine')));
    await click(btn(tx('common.delete')));
    await waitFor(() => expect(deletePayAdjustment).toHaveBeenCalledWith('x1'));
    expect(deletePayAdjustment).toHaveBeenCalledTimes(1);
  });

  it('prints the payslip of the person in a new window, with the company name and the net pay', async () => {
    const doc = { open: vi.fn(), write: vi.fn(), close: vi.fn() };
    const win = { document: doc, focus: vi.fn(), print: vi.fn() };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    await mount(<PayrollPanel {...props} />);
    await waitFor(() => hasText('Ana Fixed'));
    await clickText('Ana Fixed');
    await waitFor(() => hasText(tx('pay.printPayslip')));
    await clickText(tx('pay.printPayslip'));
    expect(openSpy).toHaveBeenCalledTimes(1);
    const html = doc.write.mock.calls[0][0] as string;
    expect(html).toContain('Acme SAS');
    expect(html).toContain('Ana Fixed');
    expect(html).toContain(formatMoney(3000, 'USD'));
    expect(html).toContain(tx('doc.net'));
    await waitFor(() => expect(win.print).toHaveBeenCalled());
    openSpy.mockRestore();
  });

  it('tells the person to allow pop-ups when the browser blocks the print window', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    await mount(<PayrollPanel {...props} />);
    await waitFor(() => hasText('Ana Fixed'));
    await clickText('Ana Fixed');
    await waitFor(() => hasText(tx('pay.printPayslip')));
    await clickText(tx('pay.printPayslip'));
    await waitFor(() => hasText(tx('pr.blocked')));
    openSpy.mockRestore();
  });

  it('a manager cannot add commissions to his own payroll row, but can view it', async () => {
    const mgr = person('m', 'Mia Manager');
    contracts.push(contract('m', { payType: 'fixed', amount: 4000 }));
    await mount(<PayrollPanel {...props} isDirector={false} currentEmployee={mgr} employees={[mgr, employees[0]]} />);
    await waitFor(() => hasText('Mia Manager'));
    await clickText('Mia Manager');
    await waitFor(() => hasText(tx('pay.hoursWorked', { hours: '' }).trim()));
    expect(findText(tx('pay.adjTitle'))).toBeDefined();
    expect(document.querySelectorAll('input[type="number"]').length).toBe(0); // no add form for his own row
    // but he can for his team member
    await click([...document.body.querySelectorAll('button')].find(b => b.textContent?.trim() === tx('common.close')));
    await clickText('Ana Fixed');
    await waitFor(() => expect(document.querySelectorAll('input[type="number"]').length).toBeGreaterThan(0));
  });
});
