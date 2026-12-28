import { describe, it, expect } from 'vitest';
import type { ErrorEvent } from '@sentry/react';
import { scrubEvent, scrubText } from '@/lib/monitoring';

describe('error reports carry no personal or pay data', () => {
  it('removes emails, amounts and quoted text from messages', () => {
    const out = scrubText('Could not pay "Ana Pérez" ana@acme.com 4,500.00 USD on 2026-10-31');
    expect(out).not.toMatch(/Ana|acme|4,500|2026/);
    expect(out).toContain('[email]');
    expect(out).toContain('[text]');
    expect(out).toContain('[n]');
  });

  it('drops the user, request data, breadcrumbs and extra context', () => {
    const event = {
      user: { email: 'ana@acme.com', id: 'u1' },
      request: { url: 'https://trackly.geovannix.com/?token=abc', data: { amount: 4500 } },
      extra: { form: { name: 'Ana' } },
      breadcrumbs: [{ message: 'clicked "Pay Ana 4500"' }],
      exception: { values: [{ type: 'Error', value: 'insert failed for ana@acme.com amount 4500' }] },
      transaction: '/payroll?employee=123#x',
    } as unknown as ErrorEvent;
    const out = scrubEvent(event);
    expect(out.user).toBeUndefined();
    expect(out.request).toBeUndefined();
    expect(out.extra).toBeUndefined();
    expect(out.breadcrumbs).toEqual([]);
    expect(out.exception?.values?.[0].value).toBe('insert failed for [email] amount [n]');
    expect(out.transaction).toBe('/payroll');
  });
});
