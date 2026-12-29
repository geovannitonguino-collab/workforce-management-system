/// <reference types="node" />
/**
 * Paid seats when adding a person to a company that pays by card (Paddle, monthly or yearly).
 *
 * GET  -> { applies, freeSeats, seatsPaid, activateOn, cycle, amount, currency, canPayNow }
 *         applies: the company has a seat limit (active Paddle subscription with seats_paid known).
 *         With a free seat the person is simply added. Without one the app asks: activate on the next renewal
 *         (activateOn, charged then) or today paying now (monthly: the full month; yearly: the prorated rest of
 *         the year, amount from Paddle's preview). Director or manager; only a director can pay (canPayNow).
 * POST { employeeId, mode: 'now' | 'renewal' } for a person waiting for activation:
 *         renewal -> the next renewal will bill them (seat quantity = everybody). Director or manager.
 *         now     -> Director only. Uses a free seat if one opened meanwhile; otherwise charges one more seat
 *                    (monthly "full_immediately", yearly "prorated_immediately"; "prevent_change" if the card
 *                    is declined, then the person stays waiting), adds it to the seats paid and activates them.
 *
 * Without Paddle configured GET answers { applies: false } so adding people keeps working as today.
 */
import { createClient } from '@supabase/supabase-js';
import { json, paddle, PaddleConfig, readPaddleConfig, serviceClient } from './_paddle.js';
import { itemsWithSeats, SeatSubscription, seatItem, seatState, syncNextRenewal } from './_seats.js';

interface SeatContext {
  org_id: string; provider: string | null; provider_subscription_id: string | null; status: string;
  is_director: boolean; seats_paid: number | null; active_count: number;
}
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Pure part, tested: is there a limit, how many seats are free, and what would paying now cost. */
export function seatQuote(c: PaddleConfig, sub: SeatSubscription, ctx: Pick<SeatContext, 'seats_paid' | 'active_count'>, now = new Date()) {
  const seat = seatItem(c, sub);
  if (sub.status !== 'active' || !seat || ctx.seats_paid === null) return { applies: false as const };
  const next = sub.next_billed_at?.slice(0, 10) ?? null;
  const cents = Number(seat.item.price?.unit_price?.amount);
  return {
    applies: true as const,
    seatsPaid: ctx.seats_paid,
    freeSeats: Math.max(0, ctx.seats_paid - ctx.active_count),
    activateOn: next && next > ymd(now) ? next : null,
    cycle: seat.yearly ? ('year' as const) : ('month' as const),
    // monthly: one full month of one seat; yearly: filled from Paddle's preview
    amount: !seat.yearly && Number.isFinite(cents) && cents > 0 ? cents / 100 : null,
    currency: seat.item.price?.unit_price?.currency_code ?? 'USD',
  };
}

async function context(c: PaddleConfig, auth: string): Promise<SeatContext | null | 'not_allowed'> {
  const asCaller = createClient(c.url, c.anonKey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await asCaller.rpc('billing_seat_context');
  if (error) return 'not_allowed';
  return Array.isArray(data) ? ((data[0] as SeatContext | undefined) ?? null) : null;
}

async function subscriptionFor(c: PaddleConfig, row: SeatContext | null) {
  if (!row || row.provider !== 'paddle' || row.status !== 'active' || !row.provider_subscription_id) return null;
  return paddle<SeatSubscription>(c, 'GET', `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}`);
}

const chargeBody = (c: PaddleConfig, sub: SeatSubscription, yearly: boolean, quantity: number) => ({
  items: itemsWithSeats(c, sub, quantity),
  proration_billing_mode: yearly ? 'prorated_immediately' : 'full_immediately',
  on_payment_failure: 'prevent_change',
});

export async function GET(request: Request): Promise<Response> {
  const c = readPaddleConfig();
  if (!c) return json(200, { applies: false });
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return json(401, { error: 'not_signed_in' });
  const ctx = await context(c, auth);
  if (ctx === 'not_allowed') return json(403, { error: 'not_allowed' });
  try {
    const sub = await subscriptionFor(c, ctx);
    if (!sub || !ctx) return json(200, { applies: false });
    const q = seatQuote(c, sub, ctx);
    if (!q.applies) return json(200, q);
    let { amount, currency } = q;
    if (q.cycle === 'year' && q.freeSeats === 0) {
      // what Paddle would charge now for one more seat for the rest of the year
      try {
        const seat = seatItem(c, sub)!;
        const p = await paddle<{ immediate_transaction?: { details?: { totals?: { grand_total?: string } }; currency_code?: string } | null }>(
          c, 'PATCH', `/subscriptions/${encodeURIComponent(sub.id)}/preview`, chargeBody(c, sub, true, seat.item.quantity + 1));
        const total = Number(p.immediate_transaction?.details?.totals?.grand_total);
        if (Number.isFinite(total) && total > 0) { amount = total / 100; currency = p.immediate_transaction?.currency_code ?? currency; }
      } catch { /* the app then shows the charge without an amount */ }
    }
    return json(200, { ...q, amount, currency, canPayNow: ctx.is_director === true });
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
  if (ctx === 'not_allowed' || !ctx) return json(403, { error: 'not_allowed' });
  const body = (await request.json().catch(() => ({}))) as { employeeId?: unknown; mode?: unknown };
  const employeeId = typeof body.employeeId === 'string' ? body.employeeId : '';
  const mode = body.mode === 'renewal' ? 'renewal' : 'now';
  if (!employeeId) return json(400, { error: 'missing_employee' });
  if (mode === 'now' && !ctx.is_director) return json(403, { error: 'not_allowed' });

  const db = serviceClient(c);
  const { data: emp } = await db.from('employees').select('id, org_id, active_from').eq('id', employeeId).maybeSingle();
  if (!emp || emp.org_id !== ctx.org_id) return json(404, { error: 'not_found' });
  if (!emp.active_from || emp.active_from <= ymd(new Date())) return json(409, { error: 'already_active' });

  let sub: SeatSubscription | null;
  try { sub = await subscriptionFor(c, ctx); } catch { return json(502, { error: 'lookup_failed' }); }
  const seat = sub ? seatItem(c, sub) : null;
  if (!sub || !seat) return json(409, { error: 'not_applicable' });

  if (mode === 'renewal') {
    try { await syncNextRenewal(c, db, ctx.org_id, sub); } catch { /* the daily sync retries tonight */ }
    return json(200, { scheduled: true });
  }

  const state = await seatState(db, ctx.org_id);
  if (!state || state.seats_paid === null) return json(409, { error: 'not_applicable' });
  let charged = false;
  if (state.active_count >= state.seats_paid) {
    try {
      await paddle(c, 'PATCH', `/subscriptions/${encodeURIComponent(sub.id)}`, chargeBody(c, sub, seat.yearly, seat.item.quantity + 1));
    } catch {
      return json(402, { error: 'charge_failed' });
    }
    charged = true;
    const { error } = await db.rpc('billing_set_seats', { p_org: ctx.org_id, p_seats: state.seats_paid + 1, p_period_start: null });
    if (error) {
      console.error(`paddle-seat: charged but could not add the seat for ${ctx.org_id}`);
      return json(500, { error: 'charged_not_activated' });
    }
  }
  const { error } = await db.from('employees').update({ active_from: null }).eq('id', employeeId);
  if (error) {
    console.error(`paddle-seat: could not activate ${employeeId}${charged ? ' after charging' : ''}`);
    return json(500, { error: charged ? 'charged_not_activated' : 'activation_failed' });
  }
  if (charged) {
    await db.from('audit_log').insert({
      org_id: ctx.org_id, actor_id: null, event: 'billing.seat_charged', entity: 'employee', entity_id: employeeId,
      details: { by: 'Paddle', mode: seat.yearly ? 'prorated_year' : 'full_month' },
    });
  }
  return json(200, { activated: true, charged });
}
