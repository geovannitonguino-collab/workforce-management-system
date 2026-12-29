/// <reference types="node" />
/**
 * Paddle webhook. The Paddle-Signature header is checked against the raw body with PADDLE_WEBHOOK_SECRET
 * (HMAC-SHA256 of "ts:body", 5-minute window) before anything else; anything else gets 400 and changes nothing.
 * Subscription events are applied with the service role through billing_apply_event, once per event.
 * Any failure answers 500 so Paddle retries.
 */
import { json, PaddleSubscription, periodEnd, readPaddleConfig, serviceClient, verifyPaddleSignature } from './_paddle.js';
import { reconcileSeats, SeatSubscription } from './_seats.js';

const HANDLED = new Set(['subscription.created', 'subscription.activated', 'subscription.updated', 'subscription.canceled', 'subscription.past_due', 'subscription.paused', 'subscription.resumed']);

export async function POST(request: Request): Promise<Response> {
  const c = readPaddleConfig();
  if (!c) return json(503, { error: 'payments_not_configured' });
  const body = await request.text();
  if (!verifyPaddleSignature(body, request.headers.get('paddle-signature'), c.webhookSecret)) {
    console.warn(`paddle webhook rejected: invalid signature (header ${request.headers.get('paddle-signature') ? 'present' : 'missing'})`);
    return json(400, { error: 'invalid_signature' });
  }

  let event: { event_id?: string; event_type?: string; data?: PaddleSubscription };
  try { event = JSON.parse(body); } catch { return json(400, { error: 'bad_payload' }); }
  if (!event.event_type || !HANDLED.has(event.event_type) || !event.data || !event.event_id) {
    console.info(`paddle webhook ignored: ${event.event_type ?? 'no type'}`);
    return json(200, { received: true, ignored: true });
  }

  const sub = event.data;
  const db = serviceClient(c);
  try {
    let org = sub.custom_data?.org_id ?? null;
    if (!org) {
      const { data } = await db.rpc('billing_org_lookup', { p_provider: 'paddle', p_customer: sub.customer_id, p_subscription: sub.id });
      org = Array.isArray(data) && data[0] ? (data[0] as { org_id: string }).org_id : null;
    }
    if (!org) {
      console.warn(`paddle webhook ${event.event_type}: no company found for this subscription`);
      return json(200, { received: true, ignored: true });
    }
    const { data: applied, error } = await db.rpc('billing_apply_event', {
      p_provider: 'paddle', p_event_id: event.event_id, p_event_type: event.event_type, p_org: org,
      p_customer: sub.customer_id, p_subscription: sub.id, p_status: sub.status,
      // a canceled subscription has no billing period: access ends when it was canceled, not on the old renewal date
      p_period_end: sub.status === 'canceled' ? (sub.canceled_at ?? new Date().toISOString()) : periodEnd(sub),
      p_canceled_at: sub.canceled_at ?? null,
    });
    if (error) throw new Error(`apply failed: ${error.message}`);
    console.info(`paddle webhook ${event.event_type} ${applied === false ? 'already applied before, skipped' : 'applied'} (status ${sub.status}, company ${org})`);
    // seats paid for this period, and the safety net when fewer seats were paid than active people
    const seats = await reconcileSeats(c, db, org, sub as SeatSubscription, event.event_type);
    console.info(`paddle webhook seats: ${seats}`);
  } catch (e) {
    console.error(`paddle webhook ${event.event_type} failed: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown'}`);
    return json(500, { error: 'processing_failed' });
  }
  return json(200, { received: true });
}
