import { supabase } from '@/lib/supabase';

/** What the provider panel sees of a client company: account data only (no pay, contracts, hours or medical files). */
export interface ProviderOrg {
  orgId: string;
  name: string;
  createdAt: string;
  country?: string;
  planId?: string;
  planName?: string;
  status?: string;
  effective?: string;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  employeeCount: number;
  maxEmployees?: number;
  suspendedAt?: string;
  suspensionReason?: string;
  lockedAt?: string;
  lockReason?: string;
  directors: { name: string; email: string; has_login: boolean }[];
  lastManualPayment?: { period_start: string; period_end: string; amount: number | null; currency: string | null; reference: string | null; recorded_at: string };
}

const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message); };

export async function providerWhoami(): Promise<boolean> {
  const { data, error } = await supabase.rpc('provider_whoami');
  return !error && data === true;
}

export async function providerListOrgs(): Promise<ProviderOrg[]> {
  const { data, error } = await supabase.rpc('provider_list_orgs');
  fail(error);
  return ((data ?? []) as Record<string, unknown>[]).map(r => ({
    orgId: r.org_id as string, name: r.name as string, createdAt: r.created_at as string,
    country: (r.country as string | null) ?? undefined,
    planId: (r.plan_id as string | null) ?? undefined, planName: (r.plan_name as string | null) ?? undefined,
    status: (r.status as string | null) ?? undefined, effective: (r.effective as string | null) ?? undefined,
    trialEndsAt: (r.trial_ends_at as string | null) ?? undefined, currentPeriodEnd: (r.current_period_end as string | null) ?? undefined,
    employeeCount: Number(r.employee_count ?? 0), maxEmployees: r.max_employees == null ? undefined : Number(r.max_employees),
    suspendedAt: (r.suspended_at as string | null) ?? undefined, suspensionReason: (r.suspension_reason as string | null) ?? undefined,
    lockedAt: (r.locked_at as string | null) ?? undefined, lockReason: (r.lock_reason as string | null) ?? undefined,
    directors: (r.directors as ProviderOrg['directors']) ?? [],
    lastManualPayment: (r.last_manual_payment as ProviderOrg['lastManualPayment'] | null) ?? undefined,
  }));
}

export async function providerCreateOrg(name: string, directorEmail: string, directorName: string, country?: string): Promise<string> {
  const { data, error } = await supabase.rpc('provider_create_org', {
    p_name: name, p_director_email: directorEmail, p_director_name: directorName, p_country: country || null,
  });
  fail(error);
  return data as string;
}

export async function providerExtendTrial(orgId: string, days: number): Promise<void> {
  const { error } = await supabase.rpc('provider_extend_trial', { p_org: orgId, p_days: days });
  fail(error);
}

export async function providerMarkPaid(orgId: string, p: { periodStart: string; periodEnd: string; planId: string; amount?: number; currency?: string; reference?: string; note?: string }): Promise<void> {
  const { error } = await supabase.rpc('provider_mark_paid', {
    p_org: orgId, p_period_start: p.periodStart, p_period_end: p.periodEnd, p_plan_id: p.planId,
    p_amount: p.amount ?? null, p_currency: p.currency || null, p_reference: p.reference || null, p_note: p.note || null,
  });
  fail(error);
}

export async function providerSetSuspended(orgId: string, suspend: boolean, reason?: string): Promise<void> {
  const { error } = await supabase.rpc('provider_set_suspended', { p_org: orgId, p_suspend: suspend, p_reason: reason || null });
  fail(error);
}

export async function providerSetLocked(orgId: string, lock: boolean, reason?: string): Promise<void> {
  const { error } = await supabase.rpc('provider_set_locked', { p_org: orgId, p_lock: lock, p_reason: reason || null });
  fail(error);
}

/** Asks the server function to email the sign-up invitation to the company's first director. */
export async function providerInviteDirector(orgId: string): Promise<'sent' | 'not_configured' | 'already_has_login' | 'no_director' | 'error'> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return 'error';
  const r = await fetch('/api/provider-invite', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ orgId }),
  });
  if (r.ok) return 'sent';
  const body = (await r.json().catch(() => ({}))) as { error?: string };
  if (r.status === 503) return 'not_configured';
  if (body.error === 'already_has_login') return 'already_has_login';
  if (body.error === 'no_director_to_invite') return 'no_director';
  return 'error';
}

/** For everyone in a client company: whether support suspended or locked the account. */
export async function getOrgAccess(): Promise<'ok' | 'suspended' | 'locked'> {
  const { data, error } = await supabase.rpc('get_org_access');
  if (error || (data !== 'suspended' && data !== 'locked')) return 'ok';
  return data;
}

/** A free-trial request sent from the public landing or pricing page. */
export interface TrialRequest {
  id: string; createdAt: string; name: string; company: string; email: string; teamSize: number;
  country?: string; message?: string; lang: 'es' | 'en'; status: 'new' | 'contacted' | 'closed'; handledAt?: string;
}

export async function providerTrialRequests(): Promise<TrialRequest[]> {
  const { data, error } = await supabase.rpc('provider_trial_requests');
  fail(error);
  return ((data ?? []) as Record<string, unknown>[]).map(r => ({
    id: r.id as string, createdAt: r.created_at as string, name: r.name as string, company: r.company as string,
    email: r.email as string, teamSize: r.team_size as number, country: (r.country as string) ?? undefined,
    message: (r.message as string) ?? undefined, lang: r.lang as 'es' | 'en', status: r.status as TrialRequest['status'],
    handledAt: (r.handled_at as string) ?? undefined,
  }));
}

export async function providerSetTrialRequestStatus(id: string, status: TrialRequest['status']): Promise<void> {
  const { error } = await supabase.rpc('provider_set_trial_request_status', { p_id: id, p_status: status });
  fail(error);
}

/** Public, no sign-in needed. Returns 'sent', 'busy' (too many requests right now) or 'error'. */
export async function requestTrial(f: { name: string; company: string; email: string; teamSize: number; country?: string; message?: string; lang: 'es' | 'en' }): Promise<'sent' | 'busy' | 'error'> {
  const { error } = await supabase.rpc('request_trial', {
    p_name: f.name, p_company: f.company, p_email: f.email, p_team_size: f.teamSize,
    p_country: f.country || null, p_message: f.message || null, p_lang: f.lang,
  });
  if (!error) return 'sent';
  return /busy/.test(error.message) ? 'busy' : 'error';
}
