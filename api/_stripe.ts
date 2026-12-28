/// <reference types="node" />
/**
 * Shared helpers for the Stripe server functions. Files that start with "_" are not deployed as endpoints.
 * Every secret is read from server environment variables only (never VITE_-prefixed); if any is missing,
 * Stripe stays off and the endpoints answer 503.
 */
import Stripe from 'stripe';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export interface StripeConfig {
  url: string; anonKey: string; serviceKey: string; stripeKey: string; webhookSecret: string;
  priceBase: string; priceSeat: string; appUrl: string;
}

export function readConfig(): StripeConfig | null {
  const c = {
    url: process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '',
    anonKey: process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? '',
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    stripeKey: process.env.STRIPE_SECRET_KEY ?? '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
    priceBase: process.env.STRIPE_PRICE_BASE_USD ?? '',
    priceSeat: process.env.STRIPE_PRICE_SEAT_USD ?? '',
    appUrl: process.env.APP_URL ?? 'https://trackly.geovannix.com',
  };
  return Object.values(c).every(Boolean) ? c : null;
}

export const stripeClient = (c: StripeConfig) => new Stripe(c.stripeKey);
export const serviceClient = (c: StripeConfig): SupabaseClient =>
  createClient(c.url, c.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

export interface DirectorContext { orgId: string; orgName: string; employeeCount: number; provider?: string; customerId?: string; status?: string; email?: string }

/** The caller must be the director of their own (not locked) company; checked by the database with the caller's token. */
export async function directorContext(request: Request, c: StripeConfig): Promise<DirectorContext | Response> {
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return json(401, { error: 'not_signed_in' });
  const asCaller = createClient(c.url, c.anonKey, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await asCaller.rpc('billing_checkout_context');
  const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  if (error || !row) return json(403, { error: 'not_allowed' });
  const { data: user } = await asCaller.auth.getUser(auth.slice(7));
  return {
    orgId: row.org_id as string, orgName: row.org_name as string, employeeCount: Number(row.employee_count ?? 0),
    provider: (row.provider as string | null) ?? undefined, customerId: (row.provider_customer_id as string | null) ?? undefined,
    status: (row.status as string | null) ?? undefined, email: user.user?.email ?? undefined,
  };
}

/** End of the paid period. Newer Stripe API versions keep it on each subscription item. */
export function periodEnd(sub: Stripe.Subscription): string | null {
  const loose = sub as unknown as { current_period_end?: number; items?: { data?: { current_period_end?: number }[] } };
  const secs = loose.current_period_end ?? loose.items?.data?.map(i => i.current_period_end ?? 0).reduce((a, b) => Math.max(a, b), 0);
  return secs ? new Date(secs * 1000).toISOString() : null;
}

export const customerId = (v: string | { id: string } | null | undefined) => (typeof v === 'string' ? v : v?.id ?? null);
