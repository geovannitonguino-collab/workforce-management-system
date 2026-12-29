/// <reference types="node" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const ORG = '11111111-2222-4333-8444-555555555555';
const state = {
  context: [] as Record<string, unknown>[],
  seatState: [] as Record<string, unknown>[],
  employee: null as Record<string, unknown> | null,
  updates: [] as Record<string, unknown>[],
  setSeats: [] as unknown[],
  audit: [] as Record<string, unknown>[],
};
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async (fn: string, args: unknown) => {
      if (fn === 'billing_seat_context') return { data: state.context, error: null };
      if (fn === 'billing_seat_state') return { data: state.seatState, error: null };
      if (fn === 'billing_set_seats') { state.setSeats.push(args); return { data: null, error: null }; }
      return { data: null, error: null };
    },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.employee }) }) }),
      update: (row: Record<string, unknown>) => ({ eq: async () => { state.updates.push(row); return { error: null }; } }),
      insert: async (row: Record<string, unknown>) => { if (table === 'audit_log') state.audit.push(row); return { error: null }; },
    }),
  }),
}));

import { GET, POST, seatQuote } from '../../api/paddle-seat';
import { readPaddleConfig } from '../../api/_paddle';

const env = {
  SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  PADDLE_API_KEY: 'pdl_sdbx_apikey_x', PADDLE_WEBHOOK_SECRET: 's', PADDLE_PRICE_BASE_USD: 'pri_base',
  PADDLE_PRICE_SEAT_USD: 'pri_seat', PADDLE_CLIENT_TOKEN: 'test_x',
  PADDLE_PRICE_BASE_USD_YEAR: 'pri_base_y', PADDLE_PRICE_SEAT_USD_YEAR: 'pri_seat_y',
};
const NOW = new Date('2027-01-10T15:00:00Z');
const sub = (over: Record<string, unknown> = {}) => ({
  id: 'sub_1', status: 'active', next_billed_at: '2099-01-14T10:00:00Z',
  items: [
    { price: { id: 'pri_base' }, quantity: 1 },
    { price: { id: 'pri_seat', unit_price: { amount: '600', currency_code: 'USD' } }, quantity: 9 },
  ],
  ...over,
});
const yearlySub = () => sub({ items: [{ price: { id: 'pri_base_y' }, quantity: 1 }, { price: { id: 'pri_seat_y' }, quantity: 9 }] });
const director = { org_id: ORG, provider: 'paddle', provider_subscription_id: 'sub_1', status: 'active', is_director: true, seats_paid: 9, active_count: 9 };
const call = (method: 'GET' | 'POST', body?: unknown) =>
  new Request('https://trackly.geovannix.com/api/paddle-seat', {
    method, headers: { Authorization: 'Bearer user-token', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });

describe('seatQuote (free seats and the price of one more)', () => {
  beforeEach(() => { Object.assign(process.env, env); });
  it('counts free seats and gives the next renewal and the monthly seat price', () => {
    const c = readPaddleConfig()!;
    expect(seatQuote(c, sub(), { seats_paid: 12, active_count: 9 }, NOW)).toEqual({
      applies: true, seatsPaid: 12, freeSeats: 3, activateOn: '2099-01-14', cycle: 'month', amount: 6, currency: 'USD',
    });
    expect(seatQuote(c, yearlySub(), { seats_paid: 9, active_count: 9 }, NOW)).toMatchObject({ applies: true, freeSeats: 0, cycle: 'year', amount: null });
  });
  it('no limit while the seats paid are unknown or the subscription is not active', () => {
    const c = readPaddleConfig()!;
    expect(seatQuote(c, sub(), { seats_paid: null, active_count: 9 }, NOW).applies).toBe(false);
    expect(seatQuote(c, sub({ status: 'past_due' }), { seats_paid: 9, active_count: 9 }, NOW).applies).toBe(false);
  });
});

describe('/api/paddle-seat', () => {
  const saved = { ...process.env };
  const fetchMock = vi.fn();
  beforeEach(() => {
    Object.assign(process.env, env);
    state.context = [director];
    state.seatState = [{ seats_paid: 9, active_count: 9, people_count: 10, seats_period_start: null }];
    state.employee = { id: 'emp_new', org_id: ORG, active_from: '2099-01-14' };
    state.updates = []; state.setSeats = []; state.audit = [];
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); });
  const patches = () => fetchMock.mock.calls.filter(([url, init]) => (init as RequestInit)?.method === 'PATCH' && !String(url).endsWith('/preview'))
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)));

  it('without Paddle configured there is no limit, so adding people works as before', async () => {
    delete process.env.PADDLE_API_KEY;
    expect(await (await GET(call('GET'))).json()).toEqual({ applies: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GET: a director can pay now; a manager cannot', async () => {
    fetchMock.mockImplementation(async () => ok(sub()));
    expect(await (await GET(call('GET'))).json()).toMatchObject({ applies: true, freeSeats: 0, activateOn: '2099-01-14', amount: 6, canPayNow: true });
    state.context = [{ ...director, is_director: false }];
    expect((await (await GET(call('GET'))).json()).canPayNow).toBe(false);
  });

  it('GET on the yearly plan asks Paddle what the rest of the year costs', async () => {
    fetchMock.mockImplementation(async (url: string) => String(url).endsWith('/preview')
      ? ok({ immediate_transaction: { currency_code: 'USD', details: { totals: { grand_total: '3400' } } } }) : ok(yearlySub()));
    expect(await (await GET(call('GET'))).json()).toMatchObject({ cycle: 'year', amount: 34, freeSeats: 0 });
  });

  it('POST now (no free seat, monthly): charges one more seat for the full month, adds the seat and activates', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => ok(init?.method === 'PATCH' ? {} : sub()));
    const r = await POST(call('POST', { employeeId: 'emp_new', mode: 'now' }));
    expect(await r.json()).toEqual({ activated: true, charged: true });
    expect(patches()).toEqual([{
      items: [{ price_id: 'pri_base', quantity: 1 }, { price_id: 'pri_seat', quantity: 10 }],
      proration_billing_mode: 'full_immediately', on_payment_failure: 'prevent_change',
    }]);
    expect(state.setSeats).toEqual([{ p_org: ORG, p_seats: 10, p_period_start: null }]);
    expect(state.updates).toEqual([{ active_from: null }]);
    expect(state.audit[0]).toMatchObject({ event: 'billing.seat_charged', entity_id: 'emp_new' });
  });

  it('POST now on the yearly plan charges the prorated rest of the year', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => ok(init?.method === 'PATCH' ? {} : yearlySub()));
    await POST(call('POST', { employeeId: 'emp_new', mode: 'now' }));
    expect(patches()[0]).toMatchObject({ proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change' });
  });

  it('POST now uses a seat that became free meanwhile, without charging', async () => {
    state.seatState = [{ seats_paid: 10, active_count: 9, people_count: 10, seats_period_start: null }];
    fetchMock.mockImplementation(async () => ok(sub()));
    expect(await (await POST(call('POST', { employeeId: 'emp_new', mode: 'now' }))).json()).toEqual({ activated: true, charged: false });
    expect(patches()).toEqual([]);
    expect(state.updates).toEqual([{ active_from: null }]);
  });

  it('a declined card leaves the person waiting (no seat, no activation)', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? new Response('{"error":{"code":"declined"}}', { status: 400 }) : ok(sub()));
    expect((await POST(call('POST', { employeeId: 'emp_new', mode: 'now' }))).status).toBe(402);
    expect(state.setSeats).toEqual([]);
    expect(state.updates).toEqual([]);
  });

  it('POST renewal (director or manager): the next renewal bills everybody, nothing is charged now', async () => {
    state.context = [{ ...director, is_director: false }];
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => ok(init?.method === 'PATCH' ? {} : sub()));
    expect(await (await POST(call('POST', { employeeId: 'emp_new', mode: 'renewal' }))).json()).toEqual({ scheduled: true });
    expect(patches()).toEqual([{ items: [{ price_id: 'pri_base', quantity: 1 }, { price_id: 'pri_seat', quantity: 10 }], proration_billing_mode: 'do_not_bill' }]);
    expect(state.updates).toEqual([]);
  });

  it('refuses a manager paying, people of another company and people already active, without calling Paddle', async () => {
    state.context = [{ ...director, is_director: false }];
    expect((await POST(call('POST', { employeeId: 'emp_new', mode: 'now' }))).status).toBe(403);
    state.context = [director];
    state.employee = { id: 'emp_x', org_id: 'other-org', active_from: '2099-01-14' };
    expect((await POST(call('POST', { employeeId: 'emp_x', mode: 'now' }))).status).toBe(404);
    state.employee = { id: 'emp_new', org_id: ORG, active_from: null };
    expect((await POST(call('POST', { employeeId: 'emp_new', mode: 'now' }))).status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.updates).toEqual([]);
  });
});
