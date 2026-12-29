/// <reference types="node" />
/**
 * Creates a Paddle transaction for the caller's company (base price once + one seat per person, USD, monthly or
 * yearly as the body's "cycle" says: { "cycle": "year" }; anything else is monthly),
 * tagged with the company in custom_data. The browser then opens Paddle's checkout for that transaction.
 * Director only (checked by the database with the caller's token). The subscription is written later by the
 * signed webhook, never here.
 */
import { createClient } from '@supabase/supabase-js';
import { json, paddle, readPaddleConfig } from './_paddle.js';

export async function POST(request: Request): Promise<Response> {
  const c = readPaddleConfig();
  if (!c) return json(503, { error: 'payments_not_configured' });
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return json(401, { error: 'not_signed_in' });

  const asCaller = createClient(c.url, c.anonKey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await asCaller.rpc('billing_checkout_context');
  const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  if (error || !row) return json(403, { error: 'not_allowed' });
  if (row.provider === 'paddle' && (row.status === 'active' || row.status === 'past_due')) return json(409, { error: 'already_subscribed' });
  const { data: user } = await asCaller.auth.getUser(auth.slice(7));
  const body = (await request.json().catch(() => ({}))) as { cycle?: unknown };
  const yearly = body.cycle === 'year';
  if (yearly && !c.yearly) return json(400, { error: 'yearly_not_available' });
  const prices = yearly && c.yearly ? c.yearly : { priceBase: c.priceBase, priceSeat: c.priceSeat };

  try {
    const txn = await paddle<{ id: string }>(c, 'POST', '/transactions', {
      items: [
        { price_id: prices.priceBase, quantity: 1 },
        { price_id: prices.priceSeat, quantity: Math.max(1, Number(row.employee_count ?? 0)) },
      ],
      custom_data: { org_id: row.org_id },
      ...(row.provider === 'paddle' && row.provider_customer_id ? { customer_id: row.provider_customer_id } : {}),
    });
    return json(200, {
      transactionId: txn.id, email: user.user?.email ?? null,
      successUrl: `${c.appUrl}/?billing=success`,
    });
  } catch {
    return json(502, { error: 'checkout_failed' });
  }
}
