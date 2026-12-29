/// <reference types="node" />
/**
 * Shared helpers for the Paddle Billing server functions (files starting with "_" are not endpoints).
 * Secrets come from server variables only; without them every Paddle endpoint answers 503.
 * PADDLE_CLIENT_TOKEN is Paddle's public client-side token (test_… / live_…): it is meant for the browser.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export interface PaddleConfig {
  url: string; anonKey: string; serviceKey: string; apiKey: string; webhookSecret: string;
  priceBase: string; priceSeat: string; clientToken: string; environment: 'sandbox' | 'production'; appUrl: string;
  /** Yearly prices (base at 65 USD/month billed yearly, seat at 72 USD/year). Optional: without both, only monthly is offered. */
  yearly: { priceBase: string; priceSeat: string } | null;
}

export function readPaddleConfig(): PaddleConfig | null {
  const environment = process.env.PADDLE_ENV === 'production' ? 'production' : 'sandbox';
  const c = {
    url: process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '',
    anonKey: process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? '',
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    apiKey: process.env.PADDLE_API_KEY ?? '',
    webhookSecret: process.env.PADDLE_WEBHOOK_SECRET ?? '',
    priceBase: process.env.PADDLE_PRICE_BASE_USD ?? '',
    priceSeat: process.env.PADDLE_PRICE_SEAT_USD ?? '',
    clientToken: process.env.PADDLE_CLIENT_TOKEN ?? '',
    appUrl: process.env.APP_URL ?? 'https://trackly.geovannix.com',
  };
  if (!Object.values(c).every(Boolean)) return null;
  const yBase = process.env.PADDLE_PRICE_BASE_USD_YEAR ?? '', ySeat = process.env.PADDLE_PRICE_SEAT_USD_YEAR ?? '';
  return { ...c, environment, yearly: yBase && ySeat ? { priceBase: yBase, priceSeat: ySeat } : null };
}

const apiBase = (c: PaddleConfig) => (c.environment === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com');

/** Calls the Paddle API from the server. Throws on any non-2xx answer. */
export async function paddle<T = Record<string, unknown>>(c: PaddleConfig, method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(apiBase(c) + path, {
    method,
    headers: { Authorization: `Bearer ${c.apiKey}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) {
    // Paddle's error code and message only (never the request, keys or customer data), to diagnose setup problems
    const e = ((await r.json().catch(() => null)) as { error?: { code?: string; detail?: string } } | null)?.error;
    console.error(`paddle ${method} ${path.split('/')[1]} -> ${r.status} ${e?.code ?? ''}: ${(e?.detail ?? '').slice(0, 300)}`);
    throw new Error(`paddle ${method} ${path} -> ${r.status}`);
  }
  return ((await r.json()) as { data: T }).data;
}

export const serviceClient = (c: PaddleConfig): SupabaseClient =>
  createClient(c.url, c.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

/**
 * Paddle-Signature: "ts=<unix seconds>;h1=<hex>" (h1 may repeat during secret rotation).
 * Signed string: `${ts}:${rawBody}`, HMAC-SHA256 with the notification secret.
 */
export function verifyPaddleSignature(rawBody: string, header: string | null, secret: string, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300): boolean {
  if (!header) return false;
  const parts = header.split(';').map(p => p.trim().split('='));
  const ts = parts.find(([k]) => k === 'ts')?.[1];
  const sigs = parts.filter(([k]) => k === 'h1').map(([, v]) => v ?? '');
  if (!ts || !/^\d+$/.test(ts) || sigs.length === 0) return false;
  if (Math.abs(nowSeconds - Number(ts)) > toleranceSeconds) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest('hex'), 'utf8');
  return sigs.some(s => {
    const given = Buffer.from(s, 'utf8');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

export interface PaddleSubscription {
  id: string; status: string; customer_id: string | null; custom_data?: { org_id?: string } | null;
  current_billing_period?: { ends_at?: string | null } | null; next_billed_at?: string | null; canceled_at?: string | null;
  items?: { price?: { id: string } | null; price_id?: string; quantity: number }[];
}

export const periodEnd = (s: PaddleSubscription) => s.current_billing_period?.ends_at ?? s.next_billed_at ?? null;
