import { supabase } from '@/lib/supabase';

export type CardProvider = 'paddle' | 'stripe';
export interface BillingConfig { provider: CardProvider | null; paddle?: { clientToken: string; environment: 'sandbox' | 'production'; yearly?: boolean } }
export type BillingCycle = 'month' | 'year';

/** Which card provider the server has configured (no secret keys are ever sent to the browser). */
export async function billingConfig(): Promise<BillingConfig> {
  try {
    const r = await fetch('/api/billing-config');
    if (!r.ok) return { provider: null };
    const c = (await r.json()) as BillingConfig;
    return c.provider === 'paddle' || c.provider === 'stripe' ? c : { provider: null };
  } catch {
    return { provider: null };
  }
}

/** How the director's company currently pays ('paddle' or 'stripe' once a card subscription exists). */
export async function billingProvider(): Promise<string | null> {
  const { data, error } = await supabase.rpc('billing_checkout_context');
  if (error || !Array.isArray(data) || !data[0]) return null;
  return ((data[0] as { provider?: string | null }).provider) ?? null;
}

async function post(path: string, body?: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'not_signed_in' };
  const r = await fetch(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return (await r.json().catch(() => ({ error: 'error' }))) as Record<string, unknown>;
}

interface PaddleJs {
  Environment: { set: (env: string) => void };
  Initialize: (o: { token: string }) => void;
  Checkout: { open: (o: Record<string, unknown>) => void };
}
let paddleReady: Promise<PaddleJs> | null = null;
/** Loads Paddle.js from Paddle's CDN only when a director starts a payment. */
function loadPaddle(cfg: NonNullable<BillingConfig['paddle']>): Promise<PaddleJs> {
  if (!paddleReady) {
    paddleReady = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
      s.async = true;
      s.onload = () => {
        const P = (window as unknown as { Paddle?: PaddleJs }).Paddle;
        if (!P) { reject(new Error('paddle missing')); return; }
        if (cfg.environment === 'sandbox') P.Environment.set('sandbox');
        P.Initialize({ token: cfg.clientToken });
        resolve(P);
      };
      s.onerror = () => { paddleReady = null; reject(new Error('paddle load failed')); };
      document.head.appendChild(s);
    });
  }
  return paddleReady;
}

/** Starts a card payment: base price + one seat per person (USD, monthly or yearly on Paddle). Returns an error code or null. */
export async function startCardCheckout(cfg: BillingConfig, cycle: BillingCycle = 'month'): Promise<string | null> {
  if (cfg.provider === 'stripe') {
    const r = await post('/api/stripe-checkout');
    if (typeof r.url === 'string') { window.location.assign(r.url); return null; }
    return String(r.error ?? 'error');
  }
  if (cfg.provider === 'paddle' && cfg.paddle) {
    const r = await post('/api/paddle-checkout', { cycle });
    if (typeof r.transactionId !== 'string') return String(r.error ?? 'error');
    try {
      const P = await loadPaddle(cfg.paddle);
      P.Checkout.open({
        transactionId: r.transactionId,
        ...(typeof r.email === 'string' ? { customer: { email: r.email } } : {}),
        settings: { successUrl: r.successUrl },
      });
      return null;
    } catch {
      return 'checkout_failed';
    }
  }
  return 'payments_not_configured';
}

/** Opens the provider's customer portal: change card, see invoices, cancel. */
export async function openBillingPortal(cfg: BillingConfig): Promise<string | null> {
  const path = cfg.provider === 'paddle' ? '/api/paddle-portal' : '/api/stripe-portal';
  const r = await post(path);
  if (typeof r.url === 'string') { window.location.assign(r.url); return null; }
  return String(r.error ?? 'error');
}

export type SeatQuote =
  | { applies: false }
  | {
      applies: true; seatsPaid: number; freeSeats: number; activateOn: string | null;
      cycle: 'month' | 'year'; amount: number | null; currency: string; canPayNow: boolean;
    };

/** Paid seats of the company (card plans only): whether a seat is free, and what adding one more would cost. */
export async function seatQuote(): Promise<SeatQuote> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { applies: false };
    const r = await fetch('/api/paddle-seat', { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return { applies: false };
    const q = (await r.json()) as SeatQuote;
    return q.applies === true && typeof q.freeSeats === 'number' ? q : { applies: false };
  } catch {
    return { applies: false };
  }
}

/** For a person waiting for activation: 'now' pays one more seat (or uses a free one) and activates them;
 *  'renewal' makes the next renewal bill them. Returns an error code or null. */
export async function settleSeat(employeeId: string, mode: 'now' | 'renewal'): Promise<string | null> {
  const r = await post('/api/paddle-seat', { employeeId, mode });
  return r.activated === true || r.scheduled === true ? null : String(r.error ?? 'error');
}
