/// <reference types="node" />
/** Opens Paddle's customer portal (card, invoices, cancel) for the caller's company. Director only. */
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
  if (row.provider !== 'paddle' || !row.provider_customer_id) return json(409, { error: 'no_card_subscription' });
  try {
    const session = await paddle<{ urls: { general: { overview: string } } }>(c, 'POST', `/customers/${encodeURIComponent(String(row.provider_customer_id))}/portal-sessions`, {});
    return json(200, { url: session.urls.general.overview });
  } catch {
    return json(502, { error: 'portal_failed' });
  }
}
