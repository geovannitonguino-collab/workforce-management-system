import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { setLang } from '@/i18n';

vi.mock('@/lib/store', () => ({
  getOrgSettings: vi.fn(async () => ({ timeZone: 'America/Bogota', country: 'Colombia', defaultCurrency: 'COP' })),
  getHolidays: vi.fn(async () => []),
  addHoliday: vi.fn(async () => undefined),
  setOrgSettings: vi.fn(async () => undefined),
  deleteHoliday: vi.fn(async () => undefined),
}));
const setShiftGrace = vi.fn(async (_m: number) => undefined);
vi.mock('@/lib/shifts', () => ({
  getShiftGrace: vi.fn(async () => 10),
  setShiftGrace: (m: number) => setShiftGrace(m),
}));

import CompanyCalendar from '@/components/CompanyCalendar';

describe('shift grace in the company settings', () => {
  afterEach(() => { setLang('en'); setShiftGrace.mockClear(); });

  it('shows the saved grace and saves a new one', async () => {
    render(<CompanyCalendar />);
    const input = await screen.findByLabelText('Minutes (0 to 120)') as HTMLInputElement;
    expect(input.value).toBe('10');
    fireEvent.change(input, { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save grace' }));
    await waitFor(() => expect(setShiftGrace).toHaveBeenCalledWith(15));
    expect((await screen.findByText('Grace saved.'))).toBeTruthy();
  });

  it('refuses anything that is not a whole number from 0 to 120', async () => {
    render(<CompanyCalendar />);
    const input = await screen.findByLabelText('Minutes (0 to 120)');
    for (const bad of ['121', '-1', '5.5', 'abc', '']) {
      fireEvent.change(input, { target: { value: bad } });
      fireEvent.click(screen.getByRole('button', { name: 'Save grace' }));
      expect(await screen.findByText('Write a whole number from 0 to 120.')).toBeTruthy();
    }
    expect(setShiftGrace).not.toHaveBeenCalled();
  });

  it('speaks Spanish', async () => {
    act(() => setLang('es'));
    render(<CompanyCalendar />);
    expect(await screen.findByText('Tolerancia de turnos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guardar tolerancia' })).toBeTruthy();
  });
});
