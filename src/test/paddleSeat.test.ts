/// <reference types="node" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const ORG = '11111111-2222-4333-8444-555555555555';
const state = {
  context: [] as Record<string, unknown>[],
  employee: null as Record<string, unknown> | null,
  updates: [] as Record<string, unknown>[],
  audit: [] as Record<string, unknown>[],
};
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async () => ({ data: state.context, error: null }),
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.employee }) }) }),
      update: (row: Record<string, unknown>) => ({ eq: async () => { state.updates.push(row); return { error: null }; } }),
      insert: async (row: Record<string, unknown>) => { if (table === 'audit_log') state.audit.push(row); return { error: null }; },
    }),
  }),
}));

import { GET, POST, seatQuote } from '../../api/paddle-seat';

const env = {
  SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  PADDLE_API_KEY: 'pdl_sdbx_apikey_x', PADDLE_WEBHOOK_SECRET: 's', PADDLE_PRICE_BASE_USD: 'pri_base',
  PADDLE_PRICE_SEAT_USD: 'pri_seat', PADDLE_CLIENT_TOKEN: 'test_x',
  PADDLE_PRICE_BASE_USD_YEAR: 'pri_base_y', PADDLE_PRICE_SEAT_USD_YEAR: 'pri_seat_y',
};
const NOW = new Date('2027-01-10T15:00:00Z');
const sub = (over: Record<string, unknown> = {}) => ({
  id: 'sub_1', status: 'active', next_billed_at: '2027-01-14T10:00:00Z',
  items: [
    { price: { id: 'pri_base' }, quantity: 1 },
    { price: { id: 'pri_seat', unit_price: { amount: '600', currency_code: 'USD' } }, quantity: 9 },
  ],
  ...over,
});
const director = { org_id: ORG, provider: 'paddle', provider_subscription_id: 'sub_1', status: 'active', is_director: true };
const call = (method: 'GET' | 'POST', body?: unknown) =>
  new Request('https://trackly.geovannix.com/api/paddle-seat', {
    method, headers: { Authorization: 'Bearer user-token', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });

describe('seatQuote (when to ask)', () => {
  it('asks on the monthly plan when today is not the renewal day, with the seat price', () => {
    expect(seatQuote(sub(), 'pri_seat', NOW)).toEqual({ applies: true, activateOn: '2027-01-14', amount: 6, currency: 'USD' });
  });
  it('does not ask on the renewal day, on the yearly plan, or when the subscription is not active', () => {
    expect(seatQuote(sub({ next_billed_at: '2027-01-10T20:00:00Z' }), 'pri_seat', NOW).applies).toBe(false);
    expect(seatQuote(sub({ items: [{ price: { id: 'pri_seat_y' }, quantity: 9 }] }), 'pri_seat', NOW).applies).toBe(false);
    expect(seatQuote(sub({ status: 'past_due' }), 'pri_seat', NOW).applies).toBe(false);
  });
});

describe('/api/paddle-seat', () => {
  const saved = { ...process.env };
  const fetchMock = vi.fn();
  beforeEach(() => {
    Object.assign(process.env, env);
    state.context = [director];
    state.employee = { id: 'emp_new', org_id: ORG, active_from: '2099-01-14' };
    state.updates = []; state.audit = [];
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); });

  it('without Paddle configured it never asks, so adding people works as before', async () => {
    delete process.env.PADDLE_API_KEY;
    expect(await (await GET(call('GET'))).json()).toEqual({ applies: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GET tells a director the activation date and that paying now is possible; a manager cannot pay now', async () => {
    fetchMock.mockImplementation(async () => ok(sub({ next_billed_at: '2099-01-14T10:00:00Z' })));
    expect(await (await GET(call('GET'))).json()).toEqual({ applies: true, activateOn: '2099-01-14', amount: 6, currency: 'USD', canPayNow: true });
    state.context = [{ ...director, is_director: false }];
    expect((await (await GET(call('GET'))).json()).canPayNow).toBe(false);
  });

  it('POST charges one more seat for the full month, then activates the person and records it', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      ok(init?.method === 'PATCH' ? {} : sub({ next_billed_at: '2099-01-14T10:00:00Z' })));
    const r = await POST(call('POST', { employeeId: 'emp_new' }));
    expect(r.status).toBe(200);
    const patch = fetchMock.mock.calls.find(([, init]) => (init as RequestInit)?.method === 'PATCH');
    expect(JSON.parse(String((patch![1] as RequestInit).body))).toEqual({
      items: [{ price_id: 'pri_base', quantity: 1 }, { price_id: 'pri_seat', quantity: 10 }],
      proration_billing_mode: 'full_immediately', on_payment_failure: 'prevent_change',
    });
    expect(state.updates).toEqual([{ active_from: null }]);
    expect(state.audit[0]).toMatchObject({ org_id: ORG, event: 'billing.seat_charged', entity_id: 'emp_new' });
  });

  it('a declined card leaves the person waiting for the renewal (no activation)', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? new Response('{"error":{"code":"declined"}}', { status: 400 }) : ok(sub({ next_billed_at: '2099-01-14T10:00:00Z' })));
    expect((await POST(call('POST', { employeeId: 'emp_new' }))).status).toBe(402);
    expect(state.updates).toEqual([]);
  });

  it('refuses managers, people of another company and people already active, without calling Paddle', async () => {
    state.context = [{ ...director, is_director: false }];
    expect((await POST(call('POST', { employeeId: 'emp_new' }))).status).toBe(403);
    state.context = [director];
    state.employee = { id: 'emp_x', org_id: 'other-org', active_from: '2099-01-14' };
    expect((await POST(call('POST', { employeeId: 'emp_x' }))).status).toBe(404);
    state.employee = { id: 'emp_new', org_id: ORG, active_from: null };
    expect((await POST(call('POST', { employeeId: 'emp_new' }))).status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.updates).toEqual([]);
  });
});
