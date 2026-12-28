/// <reference types="node" />
/**
 * Vercel serverless function: sends the sign-up invitation to a new company's first director.
 *
 * - The service role key lives ONLY in the server environment variable SUPABASE_SERVICE_ROLE_KEY
 *   (never VITE_-prefixed, never in the browser). Without it this endpoint answers 503 and does nothing.
 * - The caller must be the platform provider with a two-step (aal2) session: that is checked by the
 *   database function provider_invite_target, called WITH THE CALLER'S OWN TOKEN, which also picks the
 *   director to invite and writes the support entry in the company's audit log.
 */
import { createClient } from '@supabase/supabase-js';

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) return json(503, { error: 'invitations_not_configured' });

  const auth = request.headers.get('authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return json(401, { error: 'not_signed_in' });

  let orgId: unknown;
  try { orgId = ((await request.json()) as { orgId?: unknown }).orgId; } catch { return json(400, { error: 'bad_request' }); }
  if (typeof orgId !== 'string' || !/^[0-9a-f-]{36}$/i.test(orgId)) return json(400, { error: 'bad_request' });

  // 1. as the caller: provider + 2FA check, director lookup and audit entry
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: email, error: targetError } = await asCaller.rpc('provider_invite_target', { p_org: orgId });
  if (targetError || typeof email !== 'string') {
    // only the database's own "nobody to invite" answer is a 409; anything else (not a provider,
    // no 2FA, an invalid or expired token) is treated as not allowed
    const msg = targetError?.message ?? '';
    return msg.includes('no director waiting for an invitation') ? json(409, { error: 'no_director_to_invite' }) : json(403, { error: 'not_allowed' });
  }

  // 2. with the service role, only to send the invitation email
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const appUrl = process.env.APP_URL ?? 'https://trackly.geovannix.com';
  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: appUrl });
  if (inviteError) {
    return /registered|exists/i.test(inviteError.message) ? json(409, { error: 'already_has_login' }) : json(502, { error: 'invite_failed' });
  }
  return json(200, { ok: true });
}

export function GET(): Response {
  return json(405, { error: 'method_not_allowed' });
}
