/// <reference types="node" />
/**
 * Stripe webhook. The raw body is checked against the Stripe-Signature header with STRIPE_WEBHOOK_SECRET
 * before anything else; unsigned or tampered requests get 400 and change nothing. Verified events are applied
 * with the service role through stripe_apply_event, which ignores an event it has already applied.
 * Any failure answers 500 so Stripe retries.
 */
import type Stripe from 'stripe';
import { customerId, json, periodEnd, readConfig, serviceClient, stripeClient } from './_stripe.js';

export async function POST(request: Request): Promise<Response> {
  const c = readConfig();
  if (!c) return json(503, { error: 'payments_not_configured' });
  const stripe = stripeClient(c);
  const signature = request.headers.get('stripe-signature');
  const body = await request.text();
  let event: Stripe.Event;
  try {
    if (!signature) throw new Error('missing signature');
    event = await stripe.webhooks.constructEventAsync(body, signature, c.webhookSecret);
  } catch {
    return json(400, { error: 'invalid_signature' });
  }

  const db = serviceClient(c);
  const lookup = async (customer: string | null, subscription: string | null) => {
    const { data } = await db.rpc('stripe_org_lookup', { p_customer: customer, p_subscription: subscription });
    const row = Array.isArray(data) ? (data[0] as { org_id: string; employee_count: number } | undefined) : undefined;
    return row ?? null;
  };
  const apply = async (org: string, sub: Stripe.Subscription) => {
    const { error } = await db.rpc('stripe_apply_event', {
      p_event_id: event.id, p_event_type: event.type, p_org: org, p_customer: customerId(sub.customer), p_subscription: sub.id,
      p_status: sub.status, p_period_end: periodEnd(sub),
      p_canceled_at: sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null,
    });
    if (error) throw new Error('apply failed');
  };

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const s = event.data.object as Stripe.Checkout.Session;
        const org = s.client_reference_id ?? s.metadata?.org_id;
        const subId = typeof s.subscription === 'string' ? s.subscription : s.subscription?.id;
        if (org && subId) await apply(org, await stripe.subscriptions.retrieve(subId));
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const org = sub.metadata?.org_id ?? (await lookup(customerId(sub.customer), sub.id))?.org_id;
        if (org) await apply(org, sub);
        break;
      }
      case 'invoice.upcoming': {
        // before each renewal, charge for the people the company has at that moment
        const inv = event.data.object as unknown as { subscription?: string | { id: string }; parent?: { subscription_details?: { subscription?: string | { id: string } } } };
        const subRef = inv.parent?.subscription_details?.subscription ?? inv.subscription;
        const subId = typeof subRef === 'string' ? subRef : subRef?.id;
        if (!subId) break;
        const found = await lookup(null, subId);
        if (!found) break;
        const sub = await stripe.subscriptions.retrieve(subId);
        const seat = sub.items.data.find(i => i.price.id === c.priceSeat);
        const people = Math.max(1, found.employee_count);
        if (seat && seat.quantity !== people) {
          await stripe.subscriptionItems.update(seat.id, { quantity: people, proration_behavior: 'none' });
        }
        break;
      }
      default:
        break;
    }
  } catch {
    return json(500, { error: 'processing_failed' });
  }
  return json(200, { received: true });
}
