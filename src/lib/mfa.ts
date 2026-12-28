import { supabase } from '@/lib/supabase';

export interface TotpFactor { id: string; name: string; verified: boolean; createdAt: string }

/** The signed-in person has two-step verification on but this session has not passed it yet. */
// If the check itself fails the app still opens: the database keeps refusing data to a session
// that skipped the second step (see the mfa_for_enrolled_users migration).
export async function needsSecondStep(): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) return false;
    return data.currentLevel === 'aal1' && data.nextLevel === 'aal2';
  } catch {
    return false;
  }
}

export async function listTotpFactors(): Promise<TotpFactor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return [];
  return data.all.filter(f => f.factor_type === 'totp').map(f => ({
    id: f.id, name: f.friendly_name ?? 'Authenticator', verified: f.status === 'verified', createdAt: f.created_at,
  }));
}

/** Starts adding an authenticator app. Returns the QR image (as an <img> source) and the secret to type by hand. */
export async function startTotpEnrollment(name: string): Promise<{ factorId: string; qr: string; secret: string }> {
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: name });
  if (error || !data) throw error ?? new Error('enroll failed');
  // the SDK prefixes the raw SVG without encoding it, so a '#' in the markup would cut the image short
  const raw = data.totp.qr_code;
  const body = raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
  const qr = body.trimStart().startsWith('<') ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(body)}` : raw;
  return { factorId: data.id, qr, secret: data.totp.secret };
}

/** Checks a 6-digit code from the authenticator app; on success the session reaches the second level. */
export async function verifyTotp(factorId: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
  if (error) throw error;
}

export async function removeTotp(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw error;
}
