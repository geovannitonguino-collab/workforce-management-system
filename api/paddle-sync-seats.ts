/// <reference types="node" />
/**
 * Daily job (Vercel Cron): for every company paying with Paddle, sets the per-person item to the current number
 * of people.
 *  - Monthly: no charge now (proration "do_not_bill"); the next renewal bills the right amount.
 *  - Yearly: added people are charged now for the part of the year that is left ("prorated_immediately");
 *    fewer people are not refunded ("do_not_bill") and the next renewal bills the lower amount.
 * Only Vercel's scheduler can call it: it must send "Authorization: Bearer <CRON_SECRET>".
 */
import { json, paddle, PaddleSubscription, readPaddleConfig, serviceClient } from './_paddle.js';

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return json(401, { error: 'not_allowed' });
  const c = readPaddleConfig();
  if (!c) return json(200, { skipped: 'payments_not_configured' });

  const { data, error } = await serviceClient(c).rpc('billing_seat_list', { p_provider: 'paddle' });
  if (error) return json(500, { error: 'lookup_failed' });
  let updated = 0, failed = 0;
  for (const row of (data ?? []) as { provider_subscription_id: string; status: string; employee_count: number }[]) {
    // Paddle does not accept item changes while a subscription is past due
    if (row.status !== 'active') continue;
    try {
      const sub = await paddle<PaddleSubscription>(c, 'GET', `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}`);
      const people = Math.max(1, row.employee_count);
      const items = (sub.items ?? []).map(i => ({ price_id: i.price?.id ?? i.price_id ?? '', quantity: i.quantity }));
      const seat = items.find(i => i.price_id === c.priceSeat || (c.yearly !== null && i.price_id === c.yearly.priceSeat));
      if (!seat || seat.quantity === people) continue;
      const yearly = c.yearly !== null && seat.price_id === c.yearly.priceSeat;
      const mode = yearly && people > seat.quantity ? 'prorated_immediately' : 'do_not_bill';
      seat.quantity = people;
      // Paddle removes any item left out, so the full list is always sent
      await paddle(c, 'PATCH', `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}`, { items, proration_billing_mode: mode });
      updated++;
    } catch {
      failed++;
    }
  }
  return json(failed ? 500 : 200, { updated, failed });
}
