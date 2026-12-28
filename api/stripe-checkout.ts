/// <reference types="node" />
/**
 * Starts a Stripe Checkout for the caller's company: Trackly base price + one seat per person (USD, monthly).
 * Only the company's director can start it. The subscription is written later by the signed webhook, never here.
 */
import { directorContext, json, readConfig, stripeClient } from './_stripe.js';

export async function POST(request: Request): Promise<Response> {
  const c = readConfig();
  if (!c) return json(503, { error: 'payments_not_configured' });
  const ctx = await directorContext(request, c);
  if (ctx instanceof Response) return ctx;
  if (ctx.provider === 'stripe' && (ctx.status === 'active' || ctx.status === 'past_due')) {
    return json(409, { error: 'already_subscribed' });
  }
  const stripe = stripeClient(c);
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [
        { price: c.priceBase, quantity: 1 },
        { price: c.priceSeat, quantity: Math.max(1, ctx.employeeCount) },
      ],
      ...(ctx.customerId ? { customer: ctx.customerId } : ctx.email ? { customer_email: ctx.email } : {}),
      client_reference_id: ctx.orgId,
      metadata: { org_id: ctx.orgId },
      subscription_data: { metadata: { org_id: ctx.orgId }, description: `Trackly · ${ctx.orgName}` },
      success_url: `${c.appUrl}/?billing=success`,
      cancel_url: `${c.appUrl}/?billing=canceled`,
    });
    return session.url ? json(200, { url: session.url }) : json(502, { error: 'checkout_failed' });
  } catch {
    return json(502, { error: 'checkout_failed' });
  }
}
