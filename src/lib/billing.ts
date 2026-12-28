import { supabase } from '@/lib/supabase';

/** Whether card payments are configured on the server (no keys are ever sent to the browser). */
export async function cardPaymentsEnabled(): Promise<boolean> {
  try {
    const r = await fetch('/api/stripe-config');
    return r.ok && ((await r.json()) as { enabled?: boolean }).enabled === true;
  } catch {
    return false;
  }
}

/** How the director's company currently pays: 'stripe' once a card subscription exists. */
export async function billingProvider(): Promise<string | null> {
  const { data, error } = await supabase.rpc('billing_checkout_context');
  if (error || !Array.isArray(data) || !data[0]) return null;
  return ((data[0] as { provider?: string | null }).provider) ?? null;
}

async function post(path: string): Promise<{ url?: string; error?: string }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'not_signed_in' };
  const r = await fetch(path, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  return (await r.json().catch(() => ({ error: 'error' }))) as { url?: string; error?: string };
}

/** Sends the director to Stripe Checkout (base price + one seat per person). */
export const startCardCheckout = () => post('/api/stripe-checkout');
/** Opens the Stripe customer portal: change card, see invoices, cancel. */
export const openBillingPortal = () => post('/api/stripe-portal');
