import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY environment variables');
}

/**
 * Read the auth parameters of the landing URL BEFORE the client consumes and clears them.
 * Recovery links arrive as /#access_token=...&type=recovery, failed ones as /#error=...&error_code=otp_expired.
 */
function readLandingAuthParams(): { recovery: boolean; error: string | null; emailLink: boolean } {
  if (typeof window === 'undefined') return { recovery: false, error: null, emailLink: false };
  const raw = `${window.location.hash.replace(/^#/, '')}&${window.location.search.replace(/^\?/, '')}`;
  const params = new URLSearchParams(raw);
  return {
    // invite links also land the person with a session but no password yet
    recovery: params.get('type') === 'recovery' || params.get('type') === 'invite',
    error: params.get('error_code') ?? params.get('error'),
    // the person arrived from an email link (invite, password reset): never show them the public landing page
    emailLink: ['access_token', 'code', 'type', 'token_hash', 'error', 'error_code'].some(k => params.has(k)),
  };
}
export const landingAuth = readLandingAuthParams();

/** True when this browser keeps a sign-in (read synchronously, before the auth client answers). */
export function hasStoredSession(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i) ?? '')) return true;
  } catch { /* storage blocked */ }
  return false;
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
