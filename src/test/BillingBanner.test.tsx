import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const status = vi.fn();
const startCardCheckout = vi.fn();
const openBillingPortal = vi.fn();
const provider = vi.fn();
vi.mock('@/lib/store', () => ({ getBillingStatus: () => status() }));
vi.mock('@/lib/billing', () => ({
  billingConfig: async () => ({ provider: 'paddle', paddle: { clientToken: 'test_x', environment: 'sandbox', yearly: true } }),
  billingProvider: () => provider(),
  startCardCheckout: (...a: unknown[]) => startCardCheckout(...a),
  openBillingPortal: (...a: unknown[]) => openBillingPortal(...a),
}));

import BillingBanner from '@/components/BillingBanner';
import { setLang, translate, type Lang } from '@/i18n';

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const trial = { planId: 'trial', planName: 'Trial', status: 'trialing', effective: 'trialing', trialEndsAt: new Date(Date.now() + 14 * 86400000).toISOString(), maxEmployees: 10, employeeCount: 4, canAddEmployees: true };

describe.each(['en', 'es'] as const)('BillingBanner (%s)', (lang: Lang) => {
  const tx = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(lang, k, v);
  const re = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => new RegExp(esc(tx(k, v)));
  beforeEach(() => { setLang(lang); status.mockReset(); startCardCheckout.mockReset(); openBillingPortal.mockReset(); provider.mockReset(); });

  it('shows one short line with a button; the plans open in a dialog with totals for the team', async () => {
    status.mockResolvedValue(trial); provider.mockResolvedValue(null); startCardCheckout.mockResolvedValue(null);
    render(<MemoryRouter><BillingBanner /></MemoryRouter>);
    expect(await screen.findByText(re('bill.trial', { days: 14, people: tx('bill.people', { count: '4/10' }) }))).toBeTruthy();
    expect(screen.queryByRole('button', { name: re('bill.payYearly') })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: re('bill.choose') }));
    expect(await screen.findByText(re('bill.perYear', { amount: '1,068' }))).toBeTruthy(); // (65 + 4 x 6) x 12
    expect(screen.getByText(re('bill.perMonth', { amount: '103' }))).toBeTruthy();        // 79 + 4 x 6
    fireEvent.click(screen.getByRole('button', { name: re('bill.payYearly') }));
    await waitFor(() => expect(startCardCheckout).toHaveBeenCalledWith(expect.anything(), 'year'));
  });

  it('a company already paying by card gets the billing portal, and errors show inside the dialog', async () => {
    status.mockResolvedValue({ ...trial, planId: 'trackly', planName: 'Trackly', status: 'active', effective: 'active', trialEndsAt: undefined, maxEmployees: undefined, currentPeriodEnd: '2027-12-29T00:00:00Z' });
    provider.mockResolvedValue('paddle'); openBillingPortal.mockResolvedValue('checkout_failed');
    render(<MemoryRouter><BillingBanner /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: re('bill.manageBtn') }));
    expect(screen.queryByRole('button', { name: re('bill.payYearly') })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: re('bill.portal') }));
    expect((await screen.findByRole('alert')).textContent).toBe(tx('bill.err.checkout_failed'));
  });
});
