import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';

// Radix needs these browser APIs, which jsdom does not provide
class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);
Element.prototype.releasePointerCapture = vi.fn();

const holidays = [{ id: 'h1', date: '2026-12-25', name: 'Navidad' }, { id: 'h2', date: '2027-01-01', name: 'Año nuevo' }];
let release: (() => void) | null = null;
const deleteHoliday = vi.fn((id: string) => new Promise<void>(resolve => {
  release = () => { const i = holidays.findIndex(h => h.id === id); if (i >= 0) holidays.splice(i, 1); resolve(); };
}));
vi.mock('@/lib/store', () => ({
  getOrgSettings: vi.fn(async () => ({ timeZone: 'America/Bogota', country: 'Colombia', defaultCurrency: 'COP' })),
  getHolidays: vi.fn(async () => [...holidays]),
  addHoliday: vi.fn(async () => undefined),
  setOrgSettings: vi.fn(async () => undefined),
  deleteHoliday: (id: string) => deleteHoliday(id),
}));

vi.mock('@/lib/shifts', () => ({ getShiftGrace: vi.fn(async () => 10), setShiftGrace: vi.fn(async () => undefined) }));

import CompanyCalendar from '@/components/CompanyCalendar';
import { setLang, translate, type Lang } from '@/i18n';
import { formatDate } from '@/lib/calculations';

// the same checks run with the interface in English and in Spanish
let lang: Lang = 'en';
const tx = (k: Parameters<typeof translate>[1], v?: Record<string, string>) => translate(lang, k, v);
const exact = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

let root: Root | null = null;
let host: HTMLElement | null = null;
const tick = (ms = 20) => act(async () => { await new Promise(r => setTimeout(r, ms)); });
async function waitFor(check: () => void, timeout = 3000) {
  const start = Date.now();
  for (;;) {
    try { check(); return; } catch (e) { if (Date.now() - start > timeout) throw e; }
    await tick();
  }
}
const dialog = () => document.body.querySelector('[role="alertdialog"]') as HTMLElement | null;
const button = (label: RegExp) => [...document.body.querySelectorAll('button')].find(b => label.test(b.textContent ?? '')) as HTMLButtonElement;
const clickTrash = (date: string) => act(async () => { (document.body.querySelector(`button[aria-label="${tx('cal.remove', { date })}"]`) as HTMLElement).click(); });

function setup() {
beforeEach(async () => {
  setLang(lang);
  holidays.splice(0, holidays.length, { id: 'h1', date: '2026-12-25', name: 'Navidad' }, { id: 'h2', date: '2027-01-01', name: 'Año nuevo' });
  deleteHoliday.mockClear(); release = null;
  host = document.createElement('div'); document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(<CompanyCalendar />); });
  await waitFor(() => expect(document.body.textContent).toContain('Navidad'));
});
afterEach(async () => { await act(async () => root?.unmount()); host?.remove(); document.body.innerHTML = ''; });
}

describe.each(['en', 'es'] as const)('deleting a company holiday asks first (%s)', (l) => {
  beforeAll(() => { lang = l; });
  setup();
  it('the trash icon only opens the dialog, with the exact date and name and focus on Cancel', async () => {
    await clickTrash('2026-12-25');
    await waitFor(() => expect(dialog()).not.toBeNull());
    expect(deleteHoliday).not.toHaveBeenCalled();
    expect(dialog()!.textContent).toContain(`${formatDate('2026-12-25')} · Navidad`);
    expect(dialog()!.textContent).toContain(tx('cal.deleteTitle'));
    expect(document.activeElement?.textContent).toBe(tx('common.cancel'));
  });

  it('Cancel closes it and deletes nothing', async () => {
    await clickTrash('2026-12-25');
    await waitFor(() => expect(dialog()).not.toBeNull());
    await act(async () => { button(exact(tx('common.cancel'))).click(); });
    await waitFor(() => expect(dialog()).toBeNull());
    expect(deleteHoliday).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Navidad');
  });

  it('Delete removes exactly that holiday once, even with a double click', async () => {
    await clickTrash('2027-01-01');
    await waitFor(() => expect(dialog()).not.toBeNull());
    await act(async () => { button(exact(tx('common.delete'))).click(); });
    await waitFor(() => expect(button(exact(tx('common.delete'))).disabled).toBe(true));   // disabled while deleting
    await act(async () => { button(exact(tx('common.delete'))).click(); });                // second click is ignored
    expect(deleteHoliday).toHaveBeenCalledTimes(1);
    expect(deleteHoliday).toHaveBeenCalledWith('h2');
    await act(async () => { release!(); });
    await waitFor(() => expect(dialog()).toBeNull());
    await waitFor(() => expect(document.body.textContent).not.toContain('Año nuevo'));
    expect(document.body.textContent).toContain('Navidad');
  });
});
