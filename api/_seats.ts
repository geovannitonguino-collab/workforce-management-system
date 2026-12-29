/// <reference types="node" />
/**
 * Paid seats (files starting with "_" are not endpoints).
 *  - subscriptions.seats_paid = seats paid for the current period. The database never lets a company have more
 *    active people than that (trigger employees_paid_seats).
 *  - The Paddle seat quantity is what the NEXT renewal bills: everybody in the company, active or waiting.
 *  - Seats paid but not used (bought extra, or a person was deleted) stay free until the renewal.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { paddle, PaddleConfig } from './_paddle.js';

export interface SeatItem { price?: { id: string; unit_price?: { amount?: string; currency_code?: string } } | null; price_id?: string; quantity: number }
export interface SeatSubscription {
  id: string; status: string; next_billed_at?: string | null;
  current_billing_period?: { starts_at?: string | null; ends_at?: string | null } | null;
  items?: SeatItem[];
}
export interface SeatState { seats_paid: number | null; seats_period_start: string | null; active_count: number; people_count: number }

export const priceId = (i: SeatItem) => i.price?.id ?? i.price_id ?? '';

/** The seat item and whether it is the yearly one; null if the subscription has no Trackly seat. */
export function seatItem(c: PaddleConfig, sub: SeatSubscription): { item: SeatItem; yearly: boolean } | null {
  for (const item of sub.items ?? []) {
    if (priceId(item) === c.priceSeat) return { item, yearly: false };
    if (c.yearly && priceId(item) === c.yearly.priceSeat) return { item, yearly: true };
  }
  return null;
}

/** Same items with the seat quantity changed (Paddle removes any item left out, so the full list is always sent). */
export const itemsWithSeats = (c: PaddleConfig, sub: SeatSubscription, quantity: number) =>
  (sub.items ?? []).map(i => {
    const id = priceId(i);
    const isSeat = id === c.priceSeat || (c.yearly !== null && id === c.yearly.priceSeat);
    return { price_id: id, quantity: isSeat ? quantity : i.quantity };
  });

export async function seatState(db: SupabaseClient, org: string): Promise<SeatState | null> {
  const { data, error } = await db.rpc('billing_seat_state', { p_org: org });
  const row = Array.isArray(data) ? (data[0] as SeatState | undefined) : undefined;
  return error || !row ? null : row;
}

async function setSeats(db: SupabaseClient, org: string, seats: number, periodStart: string | null) {
  const { error } = await db.rpc('billing_set_seats', { p_org: org, p_seats: seats, p_period_start: periodStart });
  if (error) throw new Error(`set seats failed: ${error.message}`);
}

/**
 * After a subscription event (new subscription, or a new billing period = renewal): the seats paid become the
 * seat quantity Paddle billed. Safety net: if fewer seats were paid than active people (for example the customer
 * lowered the quantity in the checkout), the missing seats are charged right away, prorated.
 * Within the same period (our own quantity changes) nothing changes. Returns what it did, for the log.
 */
export async function reconcileSeats(c: PaddleConfig, db: SupabaseClient, org: string, sub: SeatSubscription, eventType: string): Promise<string> {
  if (sub.status !== 'active') return 'not active';
  const seat = seatItem(c, sub);
  if (!seat) return 'no seat item';
  const state = await seatState(db, org);
  if (!state) return 'no state';
  const periodStart = sub.current_billing_period?.starts_at ?? null;
  const fresh = eventType === 'subscription.created' || eventType === 'subscription.activated';
  const newPeriod = periodStart !== null && periodStart !== state.seats_period_start;
  if (!fresh && !newPeriod && state.seats_paid !== null) return 'same period';

  let paid = seat.item.quantity;
  if (paid < state.active_count) {
    await paddle(c, 'PATCH', `/subscriptions/${encodeURIComponent(sub.id)}`, {
      items: itemsWithSeats(c, sub, state.active_count),
      proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change',
    });
    paid = state.active_count;
  }
  await setSeats(db, org, paid, periodStart);
  return paid === seat.item.quantity ? `seats ${paid}` : `seats ${seat.item.quantity} -> ${paid} (missing seats charged)`;
}

/**
 * Makes the next renewal bill everybody in the company (active or waiting). No charge or refund now.
 * Also fills seats_paid the first time for subscriptions that existed before paid seats.
 */
export async function syncNextRenewal(c: PaddleConfig, db: SupabaseClient, org: string, sub: SeatSubscription): Promise<boolean> {
  const seat = seatItem(c, sub);
  if (!seat) return false;
  const state = await seatState(db, org);
  if (state && state.seats_paid === null) {
    await setSeats(db, org, Math.max(seat.item.quantity, state.active_count), sub.current_billing_period?.starts_at ?? null);
  }
  const people = Math.max(1, state?.people_count ?? 0);
  if (seat.item.quantity === people) return false;
  await paddle(c, 'PATCH', `/subscriptions/${encodeURIComponent(sub.id)}`, {
    items: itemsWithSeats(c, sub, people), proration_billing_mode: 'do_not_bill',
  });
  return true;
}
