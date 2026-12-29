/// <reference types="node" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';

const rpc = vi.fn();
const getUser = vi.fn(async () => ({ data: { user: { email: 'boss@client.com' } } }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url: string, key: string) => ({ rpc: (fn: string, args: unknown) => rpc(key, fn, args), auth: { getUser } }),
}));

import { verifyPaddleSignature } from '../../api/_paddle';
import { POST as webhook } from '../../api/paddle-webhook';
import { POST as checkout } from '../../api/paddle-checkout';
import { GET as syncSeats } from '../../api/paddle-sync-seats';
import { GET as config } from '../../api/billing-config';

const SECRET = 'pdl_ntfset_test_secret';
const ORG = '11111111-2222-4333-8444-555555555555';
const env = {
  SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  PADDLE_API_KEY: 'pdl_sdbx_apikey_x', PADDLE_WEBHOOK_SECRET: SECRET, PADDLE_PRICE_BASE_USD: 'pri_base',
  PADDLE_PRICE_SEAT_USD: 'pri_seat', PADDLE_CLIENT_TOKEN: 'test_clienttoken', CRON_SECRET: 'cron-secret',
};
const sign = (body: string, ts = Math.floor(Date.now() / 1000), secret = SECRET) =>
  `ts=${ts};h1=${createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex')}`;
const hook = (event: object, header?: string) => {
  const body = JSON.stringify(event);
  return new Request('https://trackly.geovannix.com/api/paddle-webhook', { method: 'POST', headers: { 'paddle-signature': header ?? sign(body) }, body });
};
const subEvent = (over: Record<string, unknown> = {}) => ({
  event_id: 'evt_1', event_type: 'subscription.updated',
  data: { id: 'sub_1', status: 'active', customer_id: 'ctm_1', custom_data: { org_id: ORG }, canceled_at: null,
          current_billing_period: { ends_at: '2027-02-01T00:00:00Z' }, next_billed_at: '2027-02-01T00:00:00Z', ...over },
});

describe('Paddle signature', () => {
  const body = '{"a":1}';
  it('accepts a correct signature, including during secret rotation (two h1 values)', () => {
    expect(verifyPaddleSignature(body, sign(body), SECRET)).toBe(true);
    const ts = Math.floor(Date.now() / 1000);
    const good = createHmac('sha256', SECRET).update(`${ts}:${body}`).digest('hex');
    expect(verifyPaddleSignature(body, `ts=${ts};h1=deadbeef;h1=${good}`, SECRET)).toBe(true);
  });
  it('rejects a wrong secret, a changed body, a missing header and an old timestamp', () => {
    expect(verifyPaddleSignature(body, sign(body, undefined, 'other'), SECRET)).toBe(false);
    expect(verifyPaddleSignature('{"a":2}', sign(body), SECRET)).toBe(false);
    expect(verifyPaddleSignature(body, null, SECRET)).toBe(false);
    expect(verifyPaddleSignature(body, sign(body, Math.floor(Date.now() / 1000) - 3600), SECRET)).toBe(false);
  });
});

describe('Paddle server functions', () => {
  const saved = { ...process.env };
  const fetchMock = vi.fn();
  beforeEach(() => {
    Object.assign(process.env, env);
    rpc.mockReset(); fetchMock.mockReset();
    rpc.mockResolvedValue({ data: true, error: null });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); });

  it('stays off (503) and the config reports no provider when a variable is missing', async () => {
    delete process.env.PADDLE_API_KEY;
    expect((await webhook(hook(subEvent()))).status).toBe(503);
    expect(await config().json()).toEqual({ provider: null });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('config exposes only the public client token and environment', async () => {
    expect(await config().json()).toEqual({ provider: 'paddle', paddle: { clientToken: 'test_clienttoken', environment: 'sandbox', yearly: false } });
    Object.assign(process.env, { PADDLE_PRICE_BASE_USD_YEAR: 'pri_base_y', PADDLE_PRICE_SEAT_USD_YEAR: 'pri_seat_y' });
    expect(await config().json()).toEqual({ provider: 'paddle', paddle: { clientToken: 'test_clienttoken', environment: 'sandbox', yearly: true } });
  });

  it('rejects unsigned or tampered webhooks without touching the database', async () => {
    expect((await webhook(hook(subEvent(), 'ts=1;h1=abc'))).status).toBe(400);
    expect((await webhook(hook(subEvent(), sign('{"other":true}')))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('applies a signed subscription event to the company in custom_data, with the service role', async () => {
    const r = await webhook(hook(subEvent({ status: 'past_due' })));
    expect(r.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('service', 'billing_apply_event', expect.objectContaining({
      p_provider: 'paddle', p_event_id: 'evt_1', p_org: ORG, p_customer: 'ctm_1', p_subscription: 'sub_1',
      p_status: 'past_due', p_period_end: '2027-02-01T00:00:00Z',
    }));
  });

  it('a canceled subscription ends access on its cancel date, not on the old renewal date', async () => {
    await webhook(hook({ ...subEvent({ status: 'canceled', canceled_at: '2026-12-29T01:30:00Z', current_billing_period: null, next_billed_at: null }), event_type: 'subscription.canceled' }));
    expect(rpc).toHaveBeenCalledWith('service', 'billing_apply_event', expect.objectContaining({
      p_status: 'canceled', p_period_end: '2026-12-29T01:30:00Z', p_canceled_at: '2026-12-29T01:30:00Z',
    }));
  });

  it('ignores event types it does not handle, and answers 500 so Paddle retries when the database fails', async () => {
    expect(await (await webhook(hook({ ...subEvent(), event_type: 'transaction.completed' }))).json()).toEqual({ received: true, ignored: true });
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect((await webhook(hook(subEvent()))).status).toBe(500);
  });

  it('checkout: only a director, base once plus one seat per person, tagged with the company', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'not allowed' } });
    expect((await checkout(new Request('https://x/api', { method: 'POST', headers: { Authorization: 'Bearer t' } }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();

    rpc.mockResolvedValue({ data: [{ org_id: ORG, employee_count: 6, provider: null, provider_customer_id: null, status: 'trialing' }], error: null });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { id: 'txn_1' } }), { status: 201 }));
    const r = await checkout(new Request('https://x/api', { method: 'POST', headers: { Authorization: 'Bearer t' } }));
    expect(await r.json()).toEqual({ transactionId: 'txn_1', email: 'boss@client.com', successUrl: 'https://trackly.geovannix.com/?billing=success' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://sandbox-api.paddle.com/transactions');
    expect(init.headers.Authorization).toBe('Bearer pdl_sdbx_apikey_x');
    expect(JSON.parse(init.body)).toEqual({ items: [{ price_id: 'pri_base', quantity: 1 }, { price_id: 'pri_seat', quantity: 6 }], custom_data: { org_id: ORG } });
  });

  it('checkout refuses a second subscription for a company already paying with Paddle', async () => {
    rpc.mockResolvedValue({ data: [{ org_id: ORG, employee_count: 6, provider: 'paddle', provider_customer_id: 'ctm_1', status: 'active' }], error: null });
    expect((await checkout(new Request('https://x/api', { method: 'POST', headers: { Authorization: 'Bearer t' } }))).status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('daily seat sync: only with the cron secret, sends the full item list and never bills immediately', async () => {
    expect((await syncSeats(new Request('https://x/api'))).status).toBe(401);
    rpc.mockResolvedValue({ data: [{ provider_subscription_id: 'sub_1', status: 'active', employee_count: 9 }], error: null });
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'sub_1', items: [{ price: { id: 'pri_base' }, quantity: 1 }, { price: { id: 'pri_seat' }, quantity: 6 }] } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: {} })));
    const r = await syncSeats(new Request('https://x/api', { headers: { Authorization: 'Bearer cron-secret' } }));
    expect(await r.json()).toEqual({ updated: 1, failed: 0 });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('https://sandbox-api.paddle.com/subscriptions/sub_1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ items: [{ price_id: 'pri_base', quantity: 1 }, { price_id: 'pri_seat', quantity: 9 }], proration_billing_mode: 'do_not_bill' });
  });

  const yearlyEnv = { PADDLE_PRICE_BASE_USD_YEAR: 'pri_base_y', PADDLE_PRICE_SEAT_USD_YEAR: 'pri_seat_y' };
  const postCheckout = (body?: object) => checkout(new Request('https://x/api', {
    method: 'POST', headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  }));

  it('checkout yearly: uses the yearly prices, and refuses yearly while they are not configured', async () => {
    rpc.mockResolvedValue({ data: [{ org_id: ORG, employee_count: 4, provider: null, provider_customer_id: null, status: 'trialing' }], error: null });
    expect((await postCheckout({ cycle: 'year' })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();

    Object.assign(process.env, yearlyEnv);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { id: 'txn_y' } }), { status: 201 }));
    expect((await postCheckout({ cycle: 'year' })).status).toBe(200);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).items).toEqual([{ price_id: 'pri_base_y', quantity: 1 }, { price_id: 'pri_seat_y', quantity: 4 }]);
    // no body or anything else stays monthly
    await postCheckout({ cycle: 'weekly' });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).items).toEqual([{ price_id: 'pri_base', quantity: 1 }, { price_id: 'pri_seat', quantity: 4 }]);
  });

  it('yearly seat sync: more people are charged now (prorated), fewer people are not refunded', async () => {
    Object.assign(process.env, yearlyEnv);
    const yearlySub = (seats: number) => new Response(JSON.stringify({ data: { id: 'sub_y', items: [{ price: { id: 'pri_base_y' }, quantity: 1 }, { price: { id: 'pri_seat_y' }, quantity: seats }] } }));
    const run = () => syncSeats(new Request('https://x/api', { headers: { Authorization: 'Bearer cron-secret' } }));

    rpc.mockResolvedValue({ data: [{ provider_subscription_id: 'sub_y', status: 'active', employee_count: 12 }], error: null });
    fetchMock.mockResolvedValueOnce(yearlySub(10)).mockResolvedValueOnce(new Response(JSON.stringify({ data: {} })));
    expect(await (await run()).json()).toEqual({ updated: 1, failed: 0 });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ items: [{ price_id: 'pri_base_y', quantity: 1 }, { price_id: 'pri_seat_y', quantity: 12 }], proration_billing_mode: 'prorated_immediately' });

    fetchMock.mockReset();
    rpc.mockResolvedValue({ data: [{ provider_subscription_id: 'sub_y', status: 'active', employee_count: 8 }], error: null });
    fetchMock.mockResolvedValueOnce(yearlySub(10)).mockResolvedValueOnce(new Response(JSON.stringify({ data: {} })));
    await run();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).proration_billing_mode).toBe('do_not_bill');
  });
});
