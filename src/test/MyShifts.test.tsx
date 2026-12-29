import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import type { Shift } from '@/lib/shifts';
import { addDays, mondayOf, todayIn } from '@/lib/shifts';
import { setLang } from '@/i18n';

const MON = mondayOf(todayIn('UTC'));
const sh = (id: string, employeeId: string, date: string, published: boolean, note?: string): Shift =>
  ({ id, employeeId, date, start: '22:00', end: '06:00', startsAt: '', endsAt: '', note, publishedAt: published ? 'x' : undefined });
// what a manager receives from the database: his own shifts plus his team's, drafts included
const rows = [
  sh('mine', 'me', MON, true, 'Front desk'),
  sh('mine-next', 'me', addDays(MON, 8), true),
  sh('my-draft', 'me', addDays(MON, 2), false, 'secret draft'),
  sh('team', 'other', addDays(MON, 3), true, 'team member'),
];
vi.mock('@/lib/store', () => ({ getOrgSettings: vi.fn(async () => ({ timeZone: 'UTC' })) }));
vi.mock('@/lib/shifts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/shifts')>()),
  getShifts: vi.fn(async () => rows),
}));

import MyShifts from '@/components/MyShifts';

describe('MyShifts', () => {
  afterEach(() => setLang('en'));

  it('shows only the person\'s own published shifts, this week and next', async () => {
    render(<MyShifts employeeId="me" />);
    expect(await screen.findByText('Front desk')).toBeTruthy();
    expect(screen.getByText('This week')).toBeTruthy();
    expect(screen.getByText('Next week')).toBeTruthy();
    expect(screen.getAllByRole('listitem').length).toBe(2);
    expect(screen.queryByText('secret draft')).toBeNull();
    expect(screen.queryByText('team member')).toBeNull();
    expect(document.getElementById('schedule')).not.toBeNull(); // the bell scrolls here
  });

  it('speaks Spanish', async () => {
    act(() => setLang('es'));
    render(<MyShifts employeeId="me" />);
    expect(await screen.findByText('Mis turnos')).toBeTruthy();
    expect(screen.getByText('La próxima semana')).toBeTruthy();
  });
});
