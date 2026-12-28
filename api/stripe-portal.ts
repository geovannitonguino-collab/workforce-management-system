/// <reference types="node" />
/** Opens the Stripe customer portal (change card, see invoices, cancel) for the caller's company. Director only. */
import { directorContext, json, readConfig, stripeClient } from './_stripe.js';

export async function POST(request: Request): Promise<Response> {
  const c = readConfig();
  if (!c) return json(503, { error: 'payments_not_configured' });
  const ctx = await directorContext(request, c);
  if (ctx instanceof Response) return ctx;
  if (ctx.provider !== 'stripe' || !ctx.customerId) return json(409, { error: 'no_card_subscription' });
  try {
    const portal = await stripeClient(c).billingPortal.sessions.create({ customer: ctx.customerId, return_url: c.appUrl });
    return json(200, { url: portal.url });
  } catch {
    return json(502, { error: 'portal_failed' });
  }
}
