/// <reference types="node" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// --- Supabase: rpc calls are recorded per key (anon = caller, service = webhook)
const rpc = vi.fn();
const getUser = vi.fn(async () => ({ data: { user: { email: 'boss@client.com' } } }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url: string, key: string) => ({ rpc: (fn: string, args: unknown) => rpc(key, fn, args), auth: { getUser } }),
}));

// --- Stripe: the real library (so signatures are real), with the network calls replaced
const retrieve = vi.fn();
const itemUpdate = vi.fn();
const sessionCreate = vi.fn();
vi.mock('stripe', async orig => {
  const Real = ((await orig()) as { default: new (k: string) => Record<string, unknown> }).default;
  class Fake extends Real {
    constructor(k: string) {
      super(k);
      (this.subscriptions as Record<string, unknown>).retrieve = retrieve;
      (this.subscriptionItems as Record<string, unknown>).update = itemUpdate;
      ((this.checkout as Record<string, Record<string, unknown>>).sessions).create = sessionCreate;
    }
  }
  return { default: Fake };
});

import Stripe from 'stripe';
import { POST as webhook } from '../../api/stripe-webhook';
import { POST as checkout } from '../../api/stripe-checkout';
import { GET as config } from '../../api/stripe-config';

const SECRET = 'whsec_test_secret';
const ORG = '11111111-2222-4333-8444-555555555555';
const env = {
  SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_BASE_USD: 'price_base', STRIPE_PRICE_SEAT_USD: 'price_seat',
};
const signed = (event: object, secret = SECRET) => {
  const payload = JSON.stringify(event);
  const header = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload, secret });
  return new Request('https://trackly.geovannix.com/api/stripe-webhook', { method: 'POST', headers: { 'stripe-signature': header }, body: payload });
};
const sub = (over: Record<string, unknown> = {}) => ({
  id: 'sub_1', object: 'subscription', customer: 'cus_1', status: 'active', canceled_at: null, metadata: { org_id: ORG },
  items: { data: [{ id: 'si_base', price: { id: 'price_base' }, quantity: 1, current_period_end: 1801000000 },
                  { id: 'si_seat', price: { id: 'price_seat' }, quantity: 5, current_period_end: 1801000000 }] }, ...over,
});

describe('Stripe server functions', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    Object.assign(process.env, env);
    rpc.mockReset(); retrieve.mockReset(); itemUpdate.mockReset(); sessionCreate.mockReset();
    rpc.mockResolvedValue({ data: true, error: null });
  });
  afterEach(() => { process.env = { ...saved }; });

  it('config says off, and every endpoint answers 503, when any variable is missing', async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;
    expect(await config().json()).toEqual({ enabled: false });
    expect((await webhook(signed({ id: 'evt', type: 'x', data: { object: {} } }))).status).toBe(503);
    expect((await checkout(new Request('https://x/api', { method: 'POST' }))).status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects unsigned and wrongly signed webhooks without touching the database', async () => {
    const unsigned = new Request('https://x/api', { method: 'POST', body: '{"id":"evt_1","type":"customer.subscription.updated"}' });
    expect((await webhook(unsigned)).status).toBe(400);
    expect((await webhook(signed({ id: 'evt_2', type: 'customer.subscription.updated', data: { object: sub() } }, 'whsec_other'))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('applies a signed subscription update with the service role', async () => {
    const r = await webhook(signed({ id: 'evt_3', type: 'customer.subscription.updated', data: { object: sub({ status: 'past_due' }) } }));
    expect(r.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('service', 'stripe_apply_event', expect.objectContaining({
      p_event_id: 'evt_3', p_org: ORG, p_customer: 'cus_1', p_subscription: 'sub_1', p_status: 'past_due',
      p_period_end: new Date(1801000000 * 1000).toISOString(),
    }));
  });

  it('after checkout, reads the subscription from Stripe and applies it to the company in client_reference_id', async () => {
    retrieve.mockResolvedValue(sub());
    const r = await webhook(signed({ id: 'evt_4', type: 'checkout.session.completed', data: { object: { id: 'cs_1', client_reference_id: ORG, subscription: 'sub_1', metadata: {} } } }));
    expect(r.status).toBe(200);
    expect(retrieve).toHaveBeenCalledWith('sub_1');
    expect(rpc).toHaveBeenCalledWith('service', 'stripe_apply_event', expect.objectContaining({ p_org: ORG, p_status: 'active' }));
  });

  it('answers 500 (so Stripe retries) when the database refuses', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect((await webhook(signed({ id: 'evt_5', type: 'customer.subscription.updated', data: { object: sub() } }))).status).toBe(500);
  });

  it('before renewal, sets the seat quantity to the current number of people', async () => {
    rpc.mockImplementation(async (_k: string, fn: string) => fn === 'stripe_org_lookup' ? { data: [{ org_id: ORG, employee_count: 8 }], error: null } : { data: true, error: null });
    retrieve.mockResolvedValue(sub());
    const r = await webhook(signed({ id: 'evt_6', type: 'invoice.upcoming', data: { object: { parent: { subscription_details: { subscription: 'sub_1' } } } } }));
    expect(r.status).toBe(200);
    expect(itemUpdate).toHaveBeenCalledWith('si_seat', { quantity: 8, proration_behavior: 'none' });
  });

  it('only a director can start a checkout (the database decides with the caller token)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not allowed' } });
    const r = await checkout(new Request('https://x/api', { method: 'POST', headers: { Authorization: 'Bearer t' } }));
    expect(r.status).toBe(403);
    expect(rpc).toHaveBeenCalledWith('anon', 'billing_checkout_context', undefined);
    expect(sessionCreate).not.toHaveBeenCalled();
  });

  it('checkout charges the base price once plus one seat per person, tagged with the company', async () => {
    rpc.mockResolvedValue({ data: [{ org_id: ORG, org_name: 'Acme', employee_count: 7, provider: null, provider_customer_id: null, status: 'trialing' }], error: null });
    sessionCreate.mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/cs_test' });
    const r = await checkout(new Request('https://x/api', { method: 'POST', headers: { Authorization: 'Bearer t' } }));
    expect(await r.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_test' });
    expect(sessionCreate).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'subscription', client_reference_id: ORG, customer_email: 'boss@client.com',
      line_items: [{ price: 'price_base', quantity: 1 }, { price: 'price_seat', quantity: 7 }],
      subscription_data: expect.objectContaining({ metadata: { org_id: ORG } }),
    }));
  });

  it('does not open a second subscription for a company that already pays by card', async () => {
    rpc.mockResolvedValue({ data: [{ org_id: ORG, org_name: 'Acme', employee_count: 7, provider: 'stripe', provider_customer_id: 'cus_1', status: 'active' }], error: null });
    const r = await checkout(new Request('https://x/api', { method: 'POST', headers: { Authorization: 'Bearer t' } }));
    expect(r.status).toBe(409);
    expect(sessionCreate).not.toHaveBeenCalled();
  });
});
