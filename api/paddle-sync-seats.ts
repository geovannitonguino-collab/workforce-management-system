/// <reference types="node" />
/**
 * Daily job (Vercel Cron): for every company paying with Paddle, sets the seat quantity to everybody in the
 * company (active or waiting for activation), so the NEXT renewal bills the right number of people.
 * No charge or refund now ("do_not_bill"), on both plans: people beyond the seats already paid are charged
 * when they are added (see /api/paddle-seat), and seats paid but not used stay free until the renewal.
 * The first run also fills the seats paid of subscriptions that existed before paid seats.
 * Only Vercel's scheduler can call it: it must send "Authorization: Bearer <CRON_SECRET>".
 */
import { json, paddle, readPaddleConfig, serviceClient } from './_paddle.js';
import { SeatSubscription, syncNextRenewal } from './_seats.js';

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return json(401, { error: 'not_allowed' });
  const c = readPaddleConfig();
  if (!c) return json(200, { skipped: 'payments_not_configured' });

  const db = serviceClient(c);
  const { data, error } = await db.rpc('billing_seat_list', { p_provider: 'paddle' });
  if (error) return json(500, { error: 'lookup_failed' });
  let updated = 0, failed = 0;
  for (const row of (data ?? []) as { org_id: string; provider_subscription_id: string; status: string }[]) {
    // Paddle does not accept item changes while a subscription is past due
    if (row.status !== 'active') continue;
    try {
      const sub = await paddle<SeatSubscription>(c, 'GET', `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}`);
      if (await syncNextRenewal(c, db, row.org_id, sub)) updated++;
    } catch {
      failed++;
    }
  }
  return json(failed ? 500 : 200, { updated, failed });
}
