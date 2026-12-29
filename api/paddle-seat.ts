/// <reference types="node" />
/**
 * Billing a person added to a company on the monthly card plan (Paddle).
 *
 * GET  -> { applies, activateOn, amount, currency, canPayNow }
 *         applies is true only for an active Paddle subscription on the MONTHLY seat price when today (UTC) is not
 *         the renewal day. Then the app asks: activate the person on the next renewal (activateOn), or today paying
 *         the person's full month now. Director or manager; only a director can pay now (canPayNow).
 * POST { employeeId } -> charges the full month of one more person now and activates that person.
 *         Director only. The person must be in the caller's company and still waiting for activation.
 *         Paddle: seat quantity + 1 with "full_immediately"; if the card is declined the change is not applied
 *         ("prevent_change") and the person stays scheduled for the next renewal.
 *
 * Without Paddle configured both answer 200 { applies: false } so adding people keeps working as today.
 */
import { createClient } from '@supabase/supabase-js';
import { json, paddle, PaddleConfig, readPaddleConfig, serviceClient } from './_paddle.js';

interface SeatItem { price?: { id: string; unit_price?: { amount?: string; currency_code?: string } } | null; price_id?: string; quantity: number }
interface SeatSubscription { id: string; status: string; next_billed_at?: string | null; items?: SeatItem[] }
interface SeatContext { org_id: string; provider: string | null; provider_subscription_id: string | null; status: string; is_director: boolean }

const priceId = (i: SeatItem) => i.price?.id ?? i.price_id ?? '';
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Pure part, tested: does the question apply, and what does it say? */
export function seatQuote(sub: SeatSubscription, monthlySeatPrice: string, now = new Date()) {
  const seat = (sub.items ?? []).find(i => priceId(i) === monthlySeatPrice);
  if (sub.status !== 'active' || !seat || !sub.next_billed_at) return { applies: false as const };
  const activateOn = sub.next_billed_at.slice(0, 10);
  if (activateOn <= ymd(now)) return { applies: false as const };
  const cents = Number(seat.price?.unit_price?.amount);
  return {
    applies: true as const, activateOn,
    amount: Number.isFinite(cents) && cents > 0 ? cents / 100 : null,
    currency: seat.price?.unit_price?.currency_code ?? 'USD',
  };
}

async function context(c: PaddleConfig, auth: string) {
  const asCaller = createClient(c.url, c.anonKey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await asCaller.rpc('billing_seat_context');
  if (error) return { error: 'not_allowed' as const };
  const row = Array.isArray(data) ? (data[0] as SeatContext | undefined) : undefined;
  return { row };
}

async function subscriptionFor(c: PaddleConfig, row: SeatContext | undefined) {
  if (!row || row.provider !== 'paddle' || row.status !== 'active' || !row.provider_subscription_id) return null;
  return paddle<SeatSubscription>(c, 'GET', `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}`);
}

export async function GET(request: Request): Promise<Response> {
  const c = readPaddleConfig();
  if (!c) return json(200, { applies: false });
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return json(401, { error: 'not_signed_in' });
  const ctx = await context(c, auth);
  if ('error' in ctx) return json(403, { error: 'not_allowed' });
  try {
    const sub = await subscriptionFor(c, ctx.row);
    if (!sub) return json(200, { applies: false });
    const q = seatQuote(sub, c.priceSeat);
    return json(200, q.applies ? { ...q, canPayNow: ctx.row?.is_director === true } : q);
  } catch {
    return json(502, { error: 'lookup_failed' });
  }
}

export async function POST(request: Request): Promise<Response> {
  const c = readPaddleConfig();
  if (!c) return json(503, { error: 'payments_not_configured' });
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return json(401, { error: 'not_signed_in' });
  const ctx = await context(c, auth);
  if ('error' in ctx || !ctx.row?.is_director) return json(403, { error: 'not_allowed' });
  const body = (await request.json().catch(() => ({}))) as { employeeId?: unknown };
  const employeeId = typeof body.employeeId === 'string' ? body.employeeId : '';
  if (!employeeId) return json(400, { error: 'missing_employee' });

  const db = serviceClient(c);
  const { data: emp } = await db.from('employees').select('id, org_id, active_from').eq('id', employeeId).maybeSingle();
  if (!emp || emp.org_id !== ctx.row.org_id) return json(404, { error: 'not_found' });
  if (!emp.active_from || emp.active_from <= ymd(new Date())) return json(409, { error: 'already_active' });

  let sub: SeatSubscription | null;
  try { sub = await subscriptionFor(c, ctx.row); } catch { return json(502, { error: 'lookup_failed' }); }
  if (!sub || !seatQuote(sub, c.priceSeat).applies) return json(409, { error: 'not_applicable' });

  // Paddle removes any item left out, so the full list is always sent
  const items = (sub.items ?? []).map(i => ({ price_id: priceId(i), quantity: i.quantity + (priceId(i) === c.priceSeat ? 1 : 0) }));
  try {
    await paddle(c, 'PATCH', `/subscriptions/${encodeURIComponent(sub.id)}`,
      { items, proration_billing_mode: 'full_immediately', on_payment_failure: 'prevent_change' });
  } catch {
    return json(402, { error: 'charge_failed' });
  }
  const { error } = await db.from('employees').update({ active_from: null }).eq('id', employeeId);
  if (error) {
    console.error(`paddle-seat: charged but could not activate ${employeeId}`);
    return json(500, { error: 'charged_not_activated' });
  }
  await db.from('audit_log').insert({
    org_id: ctx.row.org_id, actor_id: null, event: 'billing.seat_charged', entity: 'employee', entity_id: employeeId,
    details: { by: 'Paddle', mode: 'full_month' },
  });
  return json(200, { activated: true });
}
