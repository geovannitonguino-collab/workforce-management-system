import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import type { Employee, LeaveRequest } from '@/types/workforce';
import type { Shift } from '@/lib/shifts';
import { addDays, mondayOf, todayIn } from '@/lib/shifts';
import { setLang } from '@/i18n';

// Radix needs these browser APIs, which jsdom does not provide
class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);
Element.prototype.releasePointerCapture = vi.fn();

const MON = mondayOf(todayIn('UTC'));
const TUE = addDays(MON, 1);
const emp = (id: string, name: string, role: Employee['role']): Employee =>
  ({ id, name, role, email: `${id}@x.co`, hourlyRate: 0, vacationAccrualRate: 0, paidPtoLimitHours: 0, hireDate: '2025-01-01', department: 'Ops' });
const DIR = emp('dir', 'Dana Director', 'director');
const MGR = emp('mgr', 'Mario Manager', 'manager');
const E1 = emp('e1', 'Ana Ruiz', 'employee');
const E2 = emp('e2', 'Luis Pérez', 'employee');

let stored: Shift[] = [];
const sh = (id: string, employeeId: string, date: string, start: string, end: string, published = false): Shift =>
  ({ id, employeeId, date, start, end, startsAt: '', endsAt: '', publishedAt: published ? '2026-12-20T00:00:00Z' : undefined });
const leaves: LeaveRequest[] = [
  { id: 'l1', employeeId: 'e2', category: 'vacation', startDate: TUE, endDate: TUE, hours: 8, isPaid: true, unpaidHours: 0, status: 'approved', reason: '', createdAt: '' },
];

const addShift = vi.fn(async () => sh('new', 'e1', MON, '16:00', '20:00'));
const deleteShift = vi.fn(async () => {});
const publishWeek = vi.fn(async () => 1);
vi.mock('@/lib/store', () => ({
  getOrgSettings: vi.fn(async () => ({ timeZone: 'UTC' })),
  getLeaveRequests: vi.fn(async () => leaves),
}));
vi.mock('@/lib/shifts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/shifts')>()),
  getShifts: vi.fn(async () => stored),
  addShift: (...a: unknown[]) => addShift(...(a as [])),
  updateShift: vi.fn(async () => {}),
  deleteShift: (...a: unknown[]) => deleteShift(...(a as [])),
  publishWeek: (...a: unknown[]) => publishWeek(...(a as [])),
  copyPreviousWeek: vi.fn(async () => ({ copied: 0, skipped: 0 })),
}));

import ShiftSchedule from '@/components/ShiftSchedule';

// the grid shows up first; wait until the week's shifts are in it
const grid = async () => { const g = within(await screen.findByTestId('week-grid')); await g.findAllByText(/Draft|Borrador|Published|Publicado|AM|PM|:/); return g; };

describe('ShiftSchedule', () => {
  beforeEach(() => {
    setLang('en');
    stored = [sh('s1', 'e1', MON, '08:00', '16:00'), sh('s2', 'e2', MON, '22:00', '06:00', true)];
    addShift.mockClear(); deleteShift.mockClear(); publishWeek.mockClear();
  });
  afterEach(() => setLang('en'));

  it('a director schedules everybody, sees drafts and the night shift, and publishes', async () => {
    render(<ShiftSchedule employees={[DIR, MGR, E1, E2]} currentEmployee={DIR} isDirector />);
    const g = await grid();
    expect(g.getAllByLabelText(/Add a shift for Dana Director/).length).toBe(7);
    expect(g.getAllByLabelText(/Add a shift for Mario Manager/).length).toBe(7);
    expect(await g.findByLabelText(/Ana Ruiz .* Draft$/)).toBeTruthy();
    expect(g.getByLabelText(/Luis Pérez .* 10:00\s?PM – 6:00\s?AM \(\+1 day\) · Published$/)).toBeTruthy();
    const publish = screen.getByRole('button', { name: 'Publish (1)' });
    fireEvent.click(publish);
    await waitFor(() => expect(publishWeek).toHaveBeenCalledWith(MON));
    expect((await screen.findByRole('status')).textContent).toContain('1 shifts published');
  });

  it('a manager cannot schedule himself or the director, only his team', async () => {
    render(<ShiftSchedule employees={[DIR, MGR, E1, E2]} currentEmployee={MGR} isDirector={false} />);
    const g = await grid();
    expect(g.queryByLabelText(/Add a shift for Mario Manager/)).toBeNull();
    expect(g.queryByLabelText(/Add a shift for Dana Director/)).toBeNull();
    expect(g.getAllByLabelText(/Add a shift for Ana Ruiz/).length).toBe(7);
    expect(g.getAllByText('Your shifts are set by the director').length).toBe(2);
  });

  it('blocks an overlapping shift before saving, allows a back-to-back one', async () => {
    render(<ShiftSchedule employees={[E1]} currentEmployee={DIR} isDirector />);
    const g = await grid();
    fireEvent.click(g.getAllByLabelText(/Add a shift for Ana Ruiz/)[0]); // Monday
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Start'), { target: { value: '15:00' } });
    fireEvent.change(within(dialog).getByLabelText('End'), { target: { value: '20:00' } });
    expect(within(dialog).getByRole('alert').textContent).toContain('It overlaps another shift of Ana Ruiz');
    expect((within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(within(dialog).getByLabelText('Start'), { target: { value: '16:00' } });
    expect(within(dialog).queryByRole('alert')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(addShift).toHaveBeenCalledWith({ employeeId: 'e1', date: MON, start: '16:00', end: '20:00', note: '' }));
  });

  it('a night shift says it ends the next day', async () => {
    render(<ShiftSchedule employees={[E1]} currentEmployee={DIR} isDirector />);
    fireEvent.click((await grid()).getAllByLabelText(/Add a shift for Ana Ruiz/)[2]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Start'), { target: { value: '22:00' } });
    fireEvent.change(within(dialog).getByLabelText('End'), { target: { value: '06:00' } });
    expect(dialog.textContent).toContain('Length: 8 h');
    expect(dialog.textContent).toContain('Ends the next day');
  });

  it('warns about approved leave but still lets you save', async () => {
    render(<ShiftSchedule employees={[E2]} currentEmployee={DIR} isDirector />);
    fireEvent.click((await grid()).getAllByLabelText(/Add a shift for Luis Pérez/)[1]); // Tuesday, on vacation
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('leave-warning').textContent).toContain('Luis Pérez has approved leave that day (Vacation)');
    expect((within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('deleting a published shift asks first and says the person will be told', async () => {
    render(<ShiftSchedule employees={[E2]} currentEmployee={DIR} isDirector />);
    fireEvent.click(await (await grid()).findByLabelText(/Luis Pérez .* Published$/));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Luis Pérez will get a notice of the change');
    fireEvent.click(within(dialog).getByRole('button', { name: /Delete/ }));
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm.textContent).toContain('Luis Pérez will get a notice that it was canceled');
    expect(deleteShift).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(deleteShift).toHaveBeenCalledWith('s2'));
  });

  it('speaks Spanish', async () => {
    act(() => setLang('es'));
    render(<ShiftSchedule employees={[E1]} currentEmployee={DIR} isDirector />);
    await grid();
    expect(screen.getByText('Turnos')).toBeTruthy();
    await screen.findByRole('button', { name: 'Publicar (1)' });
    expect(screen.getByRole('button', { name: 'Publicar (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Copiar semana anterior/ })).toBeTruthy();
  });
});
