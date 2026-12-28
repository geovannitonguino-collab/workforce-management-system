/// <reference types="node" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const rpc = vi.fn();
const inviteUserByEmail = vi.fn();
const createClient = vi.fn((_url: string, key: string) => (key === 'service-key'
  ? { auth: { admin: { inviteUserByEmail } } }
  : { rpc }));
vi.mock('@supabase/supabase-js', () => ({ createClient: (...a: [string, string]) => createClient(...a) }));

import { POST } from '../../api/provider-invite';

const ORG = '11111111-2222-4333-8444-555555555555';
const req = (body: unknown, auth = 'Bearer user-token') =>
  new Request('https://trackly.geovannix.com/api/provider-invite', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify(body),
  });

describe('provider invitation endpoint', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
    rpc.mockReset(); inviteUserByEmail.mockReset(); createClient.mockClear();
  });
  afterEach(() => { process.env = { ...saved }; });

  it('is off (503) when the service role key is not configured, and contacts nobody', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const r = await POST(req({ orgId: ORG }));
    expect(r.status).toBe(503);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejects calls without a signed-in user and malformed bodies', async () => {
    expect((await POST(req({ orgId: ORG }, ''))).status).toBe(401);
    expect((await POST(req({ orgId: 'not-a-uuid' }))).status).toBe(400);
  });

  it('checks the provider role with the caller token and never invites when the database refuses', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not allowed' } });
    const r = await POST(req({ orgId: ORG }));
    expect(r.status).toBe(403);
    expect(createClient.mock.calls[0][1]).toBe('anon-key');
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  it('treats an invalid or expired token as not allowed, not as "nobody to invite"', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'JWSError JWSInvalidSignature' } });
    const r = await POST(req({ orgId: ORG }, 'Bearer not-a-real-token'));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: 'not_allowed' });
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  it('answers 409 when the company has no director waiting for an invitation', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'this company has no director waiting for an invitation' } });
    expect((await POST(req({ orgId: ORG }))).status).toBe(409);
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  it('invites the director the database returned, with the service role, and does not echo the email', async () => {
    rpc.mockResolvedValue({ data: 'boss@client.com', error: null });
    inviteUserByEmail.mockResolvedValue({ error: null });
    const r = await POST(req({ orgId: ORG }));
    expect(r.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('provider_invite_target', { p_org: ORG });
    expect(inviteUserByEmail).toHaveBeenCalledWith('boss@client.com', { redirectTo: 'https://trackly.geovannix.com' });
    expect(await r.text()).not.toContain('boss@client.com');
  });
});
