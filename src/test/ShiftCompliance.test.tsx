import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import type { Employee, TimeEntry } from '@/types/workforce';
import type { Shift } from '@/lib/shifts';
import { addDays, mondayOf, todayIn } from '@/lib/shifts';
import { setLang } from '@/i18n';

// a Monday at least a week back, so every shift there is finished
const MON = addDays(mondayOf(todayIn('UTC')), -7);
const emp = (id: string, name: string, department: string): Employee =>
  ({ id, name, role: 'employee', email: `${id}@x.co`, hourlyRate: 0, vacationAccrualRate: 0, paidPtoLimitHours: 0, hireDate: '2025-01-01', department });
const ANA = emp('e1', 'Ana Ruiz', 'Kitchen');
const LUIS = emp('e2', 'Luis Pérez', 'Floor');
const sh = (id: string, employeeId: string, date: string, published = true): Shift =>
  ({ id, employeeId, date, start: '08:00', end: '16:00', startsAt: `${date}T08:00:00Z`, endsAt: `${date}T16:00:00Z`, publishedAt: published ? 'x' : undefined });
const p = (employeeId: string, action: TimeEntry['action'], at: string): TimeEntry =>
  ({ id: at + employeeId + action, employeeId, action, timestamp: at, date: at.slice(0, 10) });

const shifts = [sh('a1', 'e1', MON), sh('a2', 'e1', addDays(MON, 1)), sh('l1', 'e2', MON), sh('draft', 'e2', addDays(MON, 2), false)];
const entries = [
  p('e1', 'clock_in', `${MON}T08:05:00Z`), p('e1', 'clock_out', `${MON}T16:00:00Z`),           // on time
  p('e1', 'clock_in', `${addDays(MON, 1)}T08:40:00Z`), p('e1', 'clock_out', `${addDays(MON, 1)}T16:00:00Z`), // 40 min late
  // Luis never clocks in: no-show
];
vi.mock('@/lib/store', () => ({
  getOrgSettings: vi.fn(async () => ({ timeZone: 'UTC' })),
  getTimeEntries: vi.fn(async () => entries),
  getLeaveRequests: vi.fn(async () => []),
  getContracts: vi.fn(async () => []),
}));
vi.mock('@/lib/shifts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/shifts')>()),
  getShifts: vi.fn(async () => shifts),
  getShiftGrace: vi.fn(async () => 10),
}));

import ShiftCompliance from '@/components/ShiftCompliance';

const setRange = (from: string, to: string) => {
  fireEvent.change(screen.getByLabelText(/^(From|Desde)$/), { target: { value: from } });
  fireEvent.change(screen.getByLabelText(/^(To|Hasta)$/), { target: { value: to } });
};

describe('ShiftCompliance', () => {
  beforeEach(() => setLang('en'));
  afterEach(() => setLang('en'));

  it('shows each published shift with its state and a summary', async () => {
    render(<ShiftCompliance employees={[ANA, LUIS]} />);
    await screen.findByLabelText('From');
    act(() => setRange(MON, addDays(MON, 6)));
    const rows = await screen.findAllByTestId('compliance-row');
    expect(rows.length).toBe(3); // the draft is left out
    const text = rows.map(r => r.textContent);
    expect(text.some(x => x?.includes('Ana Ruiz') && x.includes('On time'))).toBe(true);
    expect(text.some(x => x?.includes('Ana Ruiz') && x.includes('Late') && x.includes('40 min late'))).toBe(true);
    expect(text.some(x => x?.includes('Luis Pérez') && x.includes('No-show'))).toBe(true);
    const summary = screen.getByTestId('summary');
    expect(summary.textContent).toContain('33%');
    expect(summary.textContent).toContain('1 of 3 shifts');
    expect(within(screen.getByTestId('count-noShow')).getByText('1')).toBeTruthy();
    expect(screen.getByText(/Grace: 10 minutes/)).toBeTruthy();
  });

  it('filters by person and by team', async () => {
    render(<ShiftCompliance employees={[ANA, LUIS]} />);
    await screen.findByLabelText('From');
    act(() => setRange(MON, addDays(MON, 6)));
    await screen.findAllByTestId('compliance-row');
    fireEvent.change(screen.getByLabelText('Team'), { target: { value: 'Floor' } });
    expect(screen.getAllByTestId('compliance-row').map(r => r.textContent?.includes('Luis Pérez'))).toEqual([true]);
    fireEvent.change(screen.getByLabelText('Team'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Person'), { target: { value: 'e1' } });
    expect(screen.getAllByTestId('compliance-row').length).toBe(2);
  });

  it('refuses a range that is backwards or longer than 62 days', async () => {
    render(<ShiftCompliance employees={[ANA]} />);
    await screen.findByLabelText('From');
    act(() => setRange(addDays(MON, 3), MON));
    expect(screen.getByRole('alert').textContent).toContain('at most 62 days');
    act(() => setRange(addDays(MON, -70), MON));
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('speaks Spanish', async () => {
    act(() => setLang('es'));
    render(<ShiftCompliance employees={[ANA, LUIS]} />);
    await screen.findByLabelText('Desde');
    act(() => setRange(MON, addDays(MON, 6)));
    const rows = await screen.findAllByTestId('compliance-row');
    expect(screen.getByText('Cumplimiento de turnos')).toBeTruthy();
    expect(rows.some(r => r.textContent?.includes('No marcó'))).toBe(true);
    expect(rows.some(r => r.textContent?.includes('Llegó tarde') && r.textContent.includes('40 min tarde'))).toBe(true);
  });
});
