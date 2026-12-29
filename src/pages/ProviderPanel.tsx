import React, { useCallback, useEffect, useState } from 'react';
import { PRICE } from '@/lib/pricing';
import { useAuth } from '@/lib/auth';
import { needsSecondStep } from '@/lib/mfa';
import {
  ProviderOrg, providerCreateOrg, providerExtendTrial, providerInviteDirector, providerListOrgs, providerMarkPaid,
  providerSetLocked, providerSetSuspended, providerWhoami, providerTrialRequests, providerSetTrialRequestStatus, TrialRequest,
} from '@/lib/provider';
import { formatDate, getToday } from '@/lib/calculations';
import Login from '@/pages/Login';
import SecondStepScreen from '@/components/SecondStepScreen';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertTriangle, Loader2, LogOut, Plus, ShieldAlert } from 'lucide-react';
import TracklyLogo from '@/components/TracklyLogo';
import { tr, useT, type MessageKey } from '@/i18n';
import LanguageToggle from '@/components/LanguageToggle';

/** Provider-only console (Geovannix). Every action is checked again by the database. */
export default function ProviderPanel() {
  const t = useT();
  const { session, loading: authLoading, signOut } = useAuth();
  const [secondStep, setSecondStep] = useState<boolean | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) { setSecondStep(null); setAllowed(null); return; }
    needsSecondStep().then(setSecondStep);
  }, [userId]);
  useEffect(() => {
    if (secondStep === false) providerWhoami().then(setAllowed);
  }, [secondStep]);

  if (authLoading) return null;
  if (!session) return <Login />;
  if (secondStep === null) return null;
  if (secondStep) return <SecondStepScreen onVerified={() => setSecondStep(false)} onSignOut={signOut} />;
  if (allowed === null) return <div className="flex justify-center py-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!allowed) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4">
        <div className="stat-card max-w-md space-y-3 text-sm">
          <h1 className="font-serif text-xl font-semibold flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-warning" /> {t('prov.notAvailable')}</h1>
          <p>{t('prov.onlyProvider')}</p>
          <div className="flex gap-2 pt-1">
            <Button size="sm" variant="outline" onClick={() => { window.location.href = '/'; }}>{t('prov.goApp')}</Button>
            <Button size="sm" variant="ghost" onClick={signOut}>{t('common.signOut')}</Button>
          </div>
        </div>
      </div>
    );
  }
  return <Console onSignOut={signOut} />;
}

function stateLabel(o: ProviderOrg): { text: string; tone: 'ok' | 'warn' | 'danger' } {
  if (o.lockedAt) return { text: tr('prov.locked'), tone: 'danger' };
  if (o.effective === 'suspended') return { text: tr('prov.suspended'), tone: 'warn' };
  if (o.effective === 'trialing') return { text: tr('prov.trialUntil', { date: o.trialEndsAt ? formatDate(o.trialEndsAt) : '—' }), tone: 'ok' };
  if (o.effective === 'expired') return { text: tr('prov.expired'), tone: 'warn' };
  if (o.effective === 'past_due') return { text: tr('prov.pastDue'), tone: 'warn' };
  if (o.effective === 'active') return { text: o.currentPeriodEnd ? tr('prov.paidUntil', { date: formatDate(o.currentPeriodEnd) }) : tr('prov.active'), tone: 'ok' };
  return { text: o.effective ?? '—', tone: 'warn' };
}

function Console({ onSignOut }: { onSignOut: () => void }) {
  const t = useT();
  const [orgs, setOrgs] = useState<ProviderOrg[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState<null | { name: string; country: string; directorName: string; directorEmail: string }>(null);

  const load = useCallback(async () => {
    try { setOrgs(await providerListOrgs()); setError(null); }
    catch { setError(tr('prov.loadFailed')); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const current = orgs?.find(o => o.orgId === selected);

  return (
    <div className="min-h-screen">
      <header className="app-header sticky top-0 z-50">
        <div className="container flex items-center justify-between gap-3 py-3">
          <h1 className="font-serif text-lg font-semibold flex items-center gap-2"><TracklyLogo size={28} label="Trackly" /> {t('prov.title')}</h1>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <Button variant="outline" size="sm" onClick={onSignOut}><LogOut className="h-4 w-4" /><span className="hidden sm:inline"> {t('common.signOut')}</span></Button>
          </div>
        </div>
      </header>
      <main className="container py-6 space-y-5">
        <p className="text-xs text-muted-foreground">
          {t('prov.privacy')}
        </p>
        <div className="stat-card space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{t('prov.companies')} {orgs && <span className="text-muted-foreground font-normal">({orgs.length})</span>}</h2>
            <Button size="sm" className="ml-auto gap-1" onClick={() => setCreating({ name: '', country: '', directorName: '', directorEmail: '' })}><Plus className="h-4 w-4" /> {t('prov.newCompany')}</Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!orgs ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div> : (
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    {[t('prov.col.company'), t('prov.col.plan'), t('prov.col.state'), t('prov.col.people'), t('prov.col.director'), ''].map((h, i) => <TableHead key={i} className="text-xs font-semibold">{h}</TableHead>)}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orgs.map(o => {
                    const s = stateLabel(o);
                    return (
                      <TableRow key={o.orgId}>
                        <TableCell className="text-sm font-medium">{o.name}<div className="text-xs text-muted-foreground">{o.country ?? ''} · {formatDate(o.createdAt)}</div></TableCell>
                        <TableCell className="text-sm">{o.planName ?? '—'}</TableCell>
                        <TableCell className={`text-xs font-semibold ${s.tone === 'danger' ? 'text-destructive' : s.tone === 'warn' ? 'text-warning' : 'text-success'}`}>{s.text}</TableCell>
                        <TableCell className="text-sm font-mono">{o.employeeCount}{o.maxEmployees ? ` / ${o.maxEmployees}` : ''}</TableCell>
                        <TableCell className="text-xs">{o.directors.map(d => <div key={d.email}>{d.name} · {d.email}{d.has_login ? '' : ` · ${t('prov.noLogin')}`}</div>)}</TableCell>
                        <TableCell><Button size="sm" variant="outline" className="h-8" onClick={() => setSelected(o.orgId)}>{t('prov.manage')}</Button></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
        <TrialRequests onCreateCompany={r => setCreating({ name: r.company, country: r.country ?? '', directorName: r.name, directorEmail: r.email })} />
      </main>
      {creating && <CreateOrgDialog initial={creating} onClose={() => setCreating(null)} onCreated={async id => { setCreating(null); await load(); setSelected(id); }} />}
      {current && <ManageDialog org={current} onClose={() => setSelected(null)} onChanged={load} />}
    </div>
  );
}

const requestStatus = (s: TrialRequest['status']) => tr(`prov.req.${s}` as MessageKey);

/** Free-trial requests from the public site. Creating the company is still a manual step, prefilled from the request. */
function TrialRequests({ onCreateCompany }: { onCreateCompany: (r: TrialRequest) => void }) {
  const t = useT();
  const [rows, setRows] = useState<TrialRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setRows(await providerTrialRequests()); setError(null); }
    catch { setError(tr('prov.req.loadFailed')); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const setStatus = async (id: string, status: TrialRequest['status']) => {
    try { await providerSetTrialRequestStatus(id, status); await load(); }
    catch { setError(t('prov.req.updateFailed')); }
  };
  const fresh = rows?.filter(r => r.status === 'new').length ?? 0;
  return (
    <div className="stat-card space-y-4">
      <h2 className="text-base font-semibold">{t('prov.req.title')} {rows && <span className="text-muted-foreground font-normal">{t('prov.req.fresh', { n: fresh })}</span>}</h2>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!rows && !error ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        : rows && rows.length === 0 ? <p className="text-sm text-muted-foreground">{t('prov.req.none')}</p>
        : rows && (
        <div className="overflow-x-auto rounded-xl border border-border/60">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                {[t('prov.req.date'), t('prov.req.contact'), t('prov.req.team'), t('prov.req.message'), t('prov.col.state'), ''].map((h, i) => <TableHead key={i} className="text-xs font-semibold">{h}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(r => (
                <TableRow key={r.id} className={r.status === 'new' ? 'bg-secondary/10' : ''}>
                  <TableCell className="text-xs whitespace-nowrap">{formatDate(r.createdAt.slice(0, 10))}<div className="text-muted-foreground">{r.lang.toUpperCase()}</div></TableCell>
                  <TableCell className="text-sm"><span className="font-medium">{r.company}</span><div className="text-xs">{r.name} · <a className="text-primary underline" href={`mailto:${r.email}`}>{r.email}</a></div>{r.country && <div className="text-xs text-muted-foreground">{r.country}</div>}</TableCell>
                  <TableCell className="text-sm font-mono">{r.teamSize}</TableCell>
                  <TableCell className="text-xs max-w-xs whitespace-pre-wrap">{r.message ?? '—'}</TableCell>
                  <TableCell>
                    <select aria-label={t('prov.col.state')} className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={r.status} onChange={e => setStatus(r.id, e.target.value as TrialRequest['status'])}>
                      {(['new', 'contacted', 'closed'] as const).map(s => <option key={s} value={s}>{requestStatus(s)}</option>)}
                    </select>
                  </TableCell>
                  <TableCell><Button size="sm" variant="outline" className="h-8 whitespace-nowrap" onClick={() => onCreateCompany(r)}>{t('prov.req.create')}</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function CreateOrgDialog({ initial, onClose, onCreated }: { initial: { name: string; country: string; directorName: string; directorEmail: string }; onClose: () => void; onCreated: (id: string) => void }) {
  const t = useT();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(p => ({ ...p, [k]: e.target.value }));
  const submit = async () => {
    setBusy(true); setError(null);
    try { onCreated(await providerCreateOrg(f.name, f.directorEmail, f.directorName, f.country)); }
    catch (e) { setError(String((e as Error).message || t('prov.c.failed'))); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('prov.newCompany')}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>{t('prov.c.name')}</Label><Input value={f.name} onChange={set('name')} maxLength={120} /></div>
          <div><Label>{t('prov.c.country')}</Label><Input value={f.country} onChange={set('country')} maxLength={60} /></div>
          <div><Label>{t('prov.c.dirName')}</Label><Input value={f.directorName} onChange={set('directorName')} maxLength={120} /></div>
          <div><Label>{t('prov.c.dirEmail')}</Label><Input type="email" value={f.directorEmail} onChange={set('directorEmail')} /></div>
          <p className="text-xs text-muted-foreground">{t('prov.c.note')}</p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button className="w-full" disabled={busy || !f.name.trim() || !f.directorName.trim() || !f.directorEmail.trim()} onClick={submit}>
            {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} {t('prov.c.create')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ManageDialog({ org, onClose, onChanged }: { org: ProviderOrg; onClose: () => void; onChanged: () => Promise<void> }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [days, setDays] = useState(String(PRICE.trialDays));
  const [pay, setPay] = useState({ start: getToday(), end: getToday(), amount: '', currency: 'USD', reference: '', note: '' });
  const [suspendReason, setSuspendReason] = useState('');
  const [lockReason, setLockReason] = useState('');
  const [lockConfirm, setLockConfirm] = useState('');

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); await onChanged(); setMsg({ ok: true, text: done }); }
    catch (e) { setMsg({ ok: false, text: String((e as Error).message || t('common.error')) }); }
    finally { setBusy(false); }
  };
  const invite = () => run(async () => {
    const r = await providerInviteDirector(org.orgId);
    if (r === 'sent') return;
    throw new Error(t(`prov.inv.${r}` as MessageKey));
  }, t('prov.inv.sent'));

  const pendingDirector = org.directors.some(d => !d.has_login);

  return (
    <Dialog open onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{org.name}</DialogTitle></DialogHeader>
        <div className="space-y-5 text-sm">
          <p className="text-muted-foreground">{stateLabel(org).text} · {org.planName ?? '—'} · {t('prov.m.people', { n: org.employeeCount })}
            {org.lastManualPayment && <> · {t('prov.m.lastPayment', { from: formatDate(org.lastManualPayment.period_start), to: formatDate(org.lastManualPayment.period_end) })}{org.lastManualPayment.reference ? ` (${org.lastManualPayment.reference})` : ''}</>}
          </p>
          {msg && <p className={msg.ok ? 'text-success' : 'text-destructive'}>{msg.text}</p>}

          <section className="space-y-2">
            <p className="font-semibold">{t('prov.m.invitation')}</p>
            <Button size="sm" variant="outline" disabled={busy || !pendingDirector} onClick={invite}>{t('prov.m.sendInvite')}</Button>
            {!pendingDirector && <p className="text-xs text-muted-foreground">{t('prov.m.allHaveLogin')}</p>}
          </section>

          <section className="space-y-2">
            <p className="font-semibold">{t('prov.m.extend')}</p>
            <div className="flex items-end gap-2">
              <div><Label className="text-xs">{t('prov.m.days')}</Label><Input className="h-8 w-24" type="number" min={1} max={90} value={days} onChange={e => setDays(e.target.value)} /></div>
              <Button size="sm" variant="outline" disabled={busy || org.status !== 'trialing'} onClick={() => run(() => providerExtendTrial(org.orgId, parseInt(days, 10)), t('prov.m.extended'))}>{t('prov.m.extendBtn')}</Button>
            </div>
            {org.status !== 'trialing' && <p className="text-xs text-muted-foreground">{t('prov.m.onlyTrial')}</p>}
          </section>

          <section className="space-y-2">
            <p className="font-semibold">{t('prov.m.markPaidTitle')}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div><Label className="text-xs">{t('prov.m.from')}</Label><Input className="h-8" type="date" value={pay.start} onChange={e => setPay(p => ({ ...p, start: e.target.value }))} /></div>
              <div><Label className="text-xs">{t('prov.m.to')}</Label><Input className="h-8" type="date" value={pay.end} min={pay.start} onChange={e => setPay(p => ({ ...p, end: e.target.value }))} /></div>
              <div><Label className="text-xs">{t('prov.m.amount')}</Label><Input className="h-8" type="number" min={0} step="any" value={pay.amount} onChange={e => setPay(p => ({ ...p, amount: e.target.value }))} /></div>
              <div><Label className="text-xs">{t('prov.m.currency')}</Label><Input className="h-8" maxLength={3} value={pay.currency} onChange={e => setPay(p => ({ ...p, currency: e.target.value.toUpperCase() }))} /></div>
              <div><Label className="text-xs">{t('prov.m.reference')}</Label><Input className="h-8" maxLength={120} value={pay.reference} onChange={e => setPay(p => ({ ...p, reference: e.target.value }))} /></div>
              <div><Label className="text-xs">{t('prov.m.note')}</Label><Input className="h-8" maxLength={500} value={pay.note} onChange={e => setPay(p => ({ ...p, note: e.target.value }))} /></div>
            </div>
            <Button size="sm" variant="outline" disabled={busy || !pay.start || !pay.end || pay.end < pay.start}
              onClick={() => run(() => providerMarkPaid(org.orgId, {
                periodStart: pay.start, periodEnd: pay.end, planId: 'trackly',
                amount: pay.amount.trim() === '' ? undefined : Number(pay.amount), currency: pay.currency, reference: pay.reference, note: pay.note,
              }), t('prov.m.markedPaid'))}>
              {t('prov.m.markPaid')}
            </Button>
          </section>

          <section className="space-y-2">
            <p className="font-semibold">{t('prov.m.suspend')}</p>
            <p className="text-xs text-muted-foreground">{t('prov.m.suspendNote')}</p>
            {org.suspendedAt ? (
              <>
                <p className="text-xs">{t('prov.m.suspendedOn', { date: formatDate(org.suspendedAt), reason: org.suspensionReason ?? '' })}</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => providerSetSuspended(org.orgId, false), t('prov.m.reactivated'))}>{t('prov.m.reactivate')}</Button>
              </>
            ) : (
              <div className="flex gap-2">
                <Input className="h-8" placeholder={t('prov.m.reasonDirector')} maxLength={300} value={suspendReason} onChange={e => setSuspendReason(e.target.value)} />
                <Button size="sm" variant="outline" disabled={busy || suspendReason.trim().length < 3} onClick={() => run(() => providerSetSuspended(org.orgId, true, suspendReason), t('prov.m.suspendedDone'))}>{t('prov.m.suspend')}</Button>
              </div>
            )}
          </section>

          <section className="space-y-2 rounded-xl border-2 border-destructive/40 bg-destructive/5 p-3">
            <p className="font-semibold text-destructive flex items-center gap-1.5"><AlertTriangle className="h-4 w-4" /> {t('prov.m.lockTitle')}</p>
            <p className="text-xs">{t('prov.m.lockNote')}</p>
            {org.lockedAt ? (
              <>
                <p className="text-xs">{t('prov.m.lockedOn', { date: formatDate(org.lockedAt), reason: org.lockReason ?? '' })}</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => providerSetLocked(org.orgId, false), t('prov.m.unlocked'))}>{t('prov.m.unlock')}</Button>
              </>
            ) : (
              <div className="space-y-2">
                <Input className="h-8" placeholder={t('prov.m.reason')} maxLength={300} value={lockReason} onChange={e => setLockReason(e.target.value)} />
                <Input className="h-8" placeholder={t('prov.m.typeName', { name: org.name })} value={lockConfirm} onChange={e => setLockConfirm(e.target.value)} />
                <Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10"
                  disabled={busy || lockReason.trim().length < 3 || lockConfirm.trim() !== org.name}
                  onClick={() => run(() => providerSetLocked(org.orgId, true, lockReason), t('prov.m.lockedDone'))}>{t('prov.m.lock')}</Button>
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
