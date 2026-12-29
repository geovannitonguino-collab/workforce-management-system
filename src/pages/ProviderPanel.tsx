import React, { useCallback, useEffect, useState } from 'react';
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
import { AlertTriangle, Building2, Loader2, LogOut, Plus, ShieldAlert } from 'lucide-react';

/** Provider-only console (Geovannix). Every action is checked again by the database. */
export default function ProviderPanel() {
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
          <h1 className="font-serif text-xl font-semibold flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-warning" /> Not available / No disponible</h1>
          <p>This area is only for the Trackly provider, signed in with two-step verification.</p>
          <p className="text-muted-foreground">Esta sección es solo para el proveedor de Trackly, con verificación en dos pasos activada.</p>
          <div className="flex gap-2 pt-1">
            <Button size="sm" variant="outline" onClick={() => { window.location.href = '/'; }}>Go to the app / Ir a la app</Button>
            <Button size="sm" variant="ghost" onClick={signOut}>Sign out / Cerrar sesión</Button>
          </div>
        </div>
      </div>
    );
  }
  return <Console onSignOut={signOut} />;
}

function stateLabel(o: ProviderOrg): { text: string; tone: 'ok' | 'warn' | 'danger' } {
  if (o.lockedAt) return { text: 'LOCKED / BLOQUEADA', tone: 'danger' };
  if (o.effective === 'suspended') return { text: 'Suspended / Suspendida', tone: 'warn' };
  if (o.effective === 'trialing') return { text: `Trial until / Prueba hasta ${o.trialEndsAt ? formatDate(o.trialEndsAt) : '—'}`, tone: 'ok' };
  if (o.effective === 'expired') return { text: 'Expired / Vencida', tone: 'warn' };
  if (o.effective === 'past_due') return { text: 'Payment failed / Pago fallido', tone: 'warn' };
  if (o.effective === 'active') return { text: o.currentPeriodEnd ? `Paid until / Pagada hasta ${formatDate(o.currentPeriodEnd)}` : 'Active / Activa', tone: 'ok' };
  return { text: o.effective ?? '—', tone: 'warn' };
}

function Console({ onSignOut }: { onSignOut: () => void }) {
  const [orgs, setOrgs] = useState<ProviderOrg[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState<null | { name: string; country: string; directorName: string; directorEmail: string }>(null);

  const load = useCallback(async () => {
    try { setOrgs(await providerListOrgs()); setError(null); }
    catch { setError('Could not load the companies. / No se pudieron cargar las empresas.'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const current = orgs?.find(o => o.orgId === selected);

  return (
    <div className="min-h-screen">
      <header className="app-header sticky top-0 z-50">
        <div className="container flex items-center justify-between gap-3 py-3">
          <h1 className="font-serif text-lg font-semibold flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" /> Trackly · Provider / Proveedor</h1>
          <Button variant="outline" size="sm" onClick={onSignOut}><LogOut className="h-4 w-4" /><span className="hidden sm:inline"> Sign out</span></Button>
        </div>
      </header>
      <main className="container py-6 space-y-5">
        <p className="text-xs text-muted-foreground">
          Account data only: this panel never shows pay, contracts, payroll, hours or medical certificates.
          {' '}Solo datos de la cuenta: aquí no se ven sueldos, contratos, nómina, horas ni constancias.
        </p>
        <div className="stat-card space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Companies / Empresas {orgs && <span className="text-muted-foreground font-normal">({orgs.length})</span>}</h2>
            <Button size="sm" className="ml-auto gap-1" onClick={() => setCreating({ name: '', country: '', directorName: '', directorEmail: '' })}><Plus className="h-4 w-4" /> New company / Nueva empresa</Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!orgs ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div> : (
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    {['Company / Empresa', 'Plan', 'State / Estado', 'People / Personas', 'Director', ''].map(h => <TableHead key={h} className="text-xs font-semibold">{h}</TableHead>)}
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
                        <TableCell className="text-xs">{o.directors.map(d => <div key={d.email}>{d.name} · {d.email}{d.has_login ? '' : ' · no login yet / sin acceso aún'}</div>)}</TableCell>
                        <TableCell><Button size="sm" variant="outline" className="h-8" onClick={() => setSelected(o.orgId)}>Manage / Gestionar</Button></TableCell>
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

const STATUS_LABEL: Record<TrialRequest['status'], string> = { new: 'New / Nueva', contacted: 'Contacted / Contactada', closed: 'Closed / Cerrada' };

/** Free-trial requests from the public site. Creating the company is still a manual step, prefilled from the request. */
function TrialRequests({ onCreateCompany }: { onCreateCompany: (r: TrialRequest) => void }) {
  const [rows, setRows] = useState<TrialRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setRows(await providerTrialRequests()); setError(null); }
    catch { setError('Could not load the trial requests. / No se pudieron cargar las solicitudes de prueba.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const setStatus = async (id: string, status: TrialRequest['status']) => {
    try { await providerSetTrialRequestStatus(id, status); await load(); }
    catch { setError('Could not update it. / No se pudo actualizar.'); }
  };
  const fresh = rows?.filter(r => r.status === 'new').length ?? 0;
  return (
    <div className="stat-card space-y-4">
      <h2 className="text-base font-semibold">Trial requests / Solicitudes de prueba {rows && <span className="text-muted-foreground font-normal">({fresh} new / nuevas)</span>}</h2>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!rows && !error ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        : rows && rows.length === 0 ? <p className="text-sm text-muted-foreground">No requests yet. / Aún no hay solicitudes.</p>
        : rows && (
        <div className="overflow-x-auto rounded-xl border border-border/60">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                {['Date / Fecha', 'Contact / Contacto', 'Team / Equipo', 'Message / Mensaje', 'State / Estado', ''].map(h => <TableHead key={h} className="text-xs font-semibold">{h}</TableHead>)}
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
                    <select aria-label="State / Estado" className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={r.status} onChange={e => setStatus(r.id, e.target.value as TrialRequest['status'])}>
                      {(['new', 'contacted', 'closed'] as const).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                  </TableCell>
                  <TableCell><Button size="sm" variant="outline" className="h-8 whitespace-nowrap" onClick={() => onCreateCompany(r)}>Create company / Crear empresa</Button></TableCell>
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
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(p => ({ ...p, [k]: e.target.value }));
  const submit = async () => {
    setBusy(true); setError(null);
    try { onCreated(await providerCreateOrg(f.name, f.directorEmail, f.directorName, f.country)); }
    catch (e) { setError(String((e as Error).message || 'Could not create it. / No se pudo crear.')); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New company / Nueva empresa</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Company name / Nombre de la empresa</Label><Input value={f.name} onChange={set('name')} maxLength={120} /></div>
          <div><Label>Country (optional) / País (opcional)</Label><Input value={f.country} onChange={set('country')} maxLength={60} /></div>
          <div><Label>First director, name / Primer director, nombre</Label><Input value={f.directorName} onChange={set('directorName')} maxLength={120} /></div>
          <div><Label>First director, work email / Correo de trabajo</Label><Input type="email" value={f.directorEmail} onChange={set('directorEmail')} /></div>
          <p className="text-xs text-muted-foreground">The company starts on the free trial. After creating it, send the invitation from "Manage". / La empresa empieza en prueba gratis; la invitación se envía desde "Gestionar".</p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button className="w-full" disabled={busy || !f.name.trim() || !f.directorName.trim() || !f.directorEmail.trim()} onClick={submit}>
            {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Create / Crear
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ManageDialog({ org, onClose, onChanged }: { org: ProviderOrg; onClose: () => void; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [days, setDays] = useState('14');
  const [pay, setPay] = useState({ start: getToday(), end: getToday(), amount: '', currency: 'USD', reference: '', note: '' });
  const [suspendReason, setSuspendReason] = useState('');
  const [lockReason, setLockReason] = useState('');
  const [lockConfirm, setLockConfirm] = useState('');

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); await onChanged(); setMsg({ ok: true, text: done }); }
    catch (e) { setMsg({ ok: false, text: String((e as Error).message || 'Error') }); }
    finally { setBusy(false); }
  };
  const invite = () => run(async () => {
    const r = await providerInviteDirector(org.orgId);
    if (r === 'sent') return;
    throw new Error({
      not_configured: 'Invitations are off: SUPABASE_SERVICE_ROLE_KEY is not set in Vercel. / Falta la clave de servicio en Vercel.',
      already_has_login: 'The director already has a login. / El director ya tiene acceso.',
      no_director: 'No director is waiting for an invitation. / No hay director pendiente de invitación.',
      error: 'Could not send it. / No se pudo enviar.',
    }[r]);
  }, 'Invitation sent. / Invitación enviada.');

  const pendingDirector = org.directors.some(d => !d.has_login);

  return (
    <Dialog open onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{org.name}</DialogTitle></DialogHeader>
        <div className="space-y-5 text-sm">
          <p className="text-muted-foreground">{stateLabel(org).text} · {org.planName ?? '—'} · {org.employeeCount} people / personas
            {org.lastManualPayment && <> · last manual payment / último pago manual: {org.lastManualPayment.period_start} → {org.lastManualPayment.period_end}{org.lastManualPayment.reference ? ` (${org.lastManualPayment.reference})` : ''}</>}
          </p>
          {msg && <p className={msg.ok ? 'text-success' : 'text-destructive'}>{msg.text}</p>}

          <section className="space-y-2">
            <p className="font-semibold">Invitation / Invitación</p>
            <Button size="sm" variant="outline" disabled={busy || !pendingDirector} onClick={invite}>Send invitation to the director / Enviar invitación al director</Button>
            {!pendingDirector && <p className="text-xs text-muted-foreground">Every director already has a login. / Todos los directores ya tienen acceso.</p>}
          </section>

          <section className="space-y-2">
            <p className="font-semibold">Extend free trial / Extender prueba</p>
            <div className="flex items-end gap-2">
              <div><Label className="text-xs">Days / Días (1–90)</Label><Input className="h-8 w-24" type="number" min={1} max={90} value={days} onChange={e => setDays(e.target.value)} /></div>
              <Button size="sm" variant="outline" disabled={busy || org.status !== 'trialing'} onClick={() => run(() => providerExtendTrial(org.orgId, parseInt(days, 10)), 'Trial extended. / Prueba extendida.')}>Extend / Extender</Button>
            </div>
            {org.status !== 'trialing' && <p className="text-xs text-muted-foreground">Only for companies on the free trial. / Solo para empresas en prueba.</p>}
          </section>

          <section className="space-y-2">
            <p className="font-semibold">Mark a period as paid (transfer) / Marcar periodo pagado (transferencia)</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div><Label className="text-xs">From / Desde</Label><Input className="h-8" type="date" value={pay.start} onChange={e => setPay(p => ({ ...p, start: e.target.value }))} /></div>
              <div><Label className="text-xs">To / Hasta</Label><Input className="h-8" type="date" value={pay.end} min={pay.start} onChange={e => setPay(p => ({ ...p, end: e.target.value }))} /></div>
              <div><Label className="text-xs">Amount (optional) / Monto</Label><Input className="h-8" type="number" min={0} step="any" value={pay.amount} onChange={e => setPay(p => ({ ...p, amount: e.target.value }))} /></div>
              <div><Label className="text-xs">Currency / Moneda</Label><Input className="h-8" maxLength={3} value={pay.currency} onChange={e => setPay(p => ({ ...p, currency: e.target.value.toUpperCase() }))} /></div>
              <div><Label className="text-xs">Reference / Referencia</Label><Input className="h-8" maxLength={120} value={pay.reference} onChange={e => setPay(p => ({ ...p, reference: e.target.value }))} /></div>
              <div><Label className="text-xs">Note / Nota</Label><Input className="h-8" maxLength={500} value={pay.note} onChange={e => setPay(p => ({ ...p, note: e.target.value }))} /></div>
            </div>
            <Button size="sm" variant="outline" disabled={busy || !pay.start || !pay.end || pay.end < pay.start}
              onClick={() => run(() => providerMarkPaid(org.orgId, {
                periodStart: pay.start, periodEnd: pay.end, planId: 'trackly',
                amount: pay.amount.trim() === '' ? undefined : Number(pay.amount), currency: pay.currency, reference: pay.reference, note: pay.note,
              }), 'Period marked as paid on the Trackly plan. / Periodo marcado como pagado (plan Trackly).')}>
              Mark paid / Marcar pagado
            </Button>
          </section>

          <section className="space-y-2">
            <p className="font-semibold">Suspend / Suspender</p>
            <p className="text-xs text-muted-foreground">Like an expired plan: no new people and no admin changes; clocking in, leave requests and approvals keep working. / Como un plan vencido.</p>
            {org.suspendedAt ? (
              <>
                <p className="text-xs">Suspended {formatDate(org.suspendedAt)}: {org.suspensionReason}</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => providerSetSuspended(org.orgId, false), 'Reactivated. / Reactivada.')}>Reactivate / Reactivar</Button>
              </>
            ) : (
              <div className="flex gap-2">
                <Input className="h-8" placeholder="Reason (the director will see it) / Motivo (lo verá el director)" maxLength={300} value={suspendReason} onChange={e => setSuspendReason(e.target.value)} />
                <Button size="sm" variant="outline" disabled={busy || suspendReason.trim().length < 3} onClick={() => run(() => providerSetSuspended(org.orgId, true, suspendReason), 'Suspended. / Suspendida.')}>Suspend / Suspender</Button>
              </div>
            )}
          </section>

          <section className="space-y-2 rounded-xl border-2 border-destructive/40 bg-destructive/5 p-3">
            <p className="font-semibold text-destructive flex items-center gap-1.5"><AlertTriangle className="h-4 w-4" /> Full lock — security or abuse only / Bloqueo total — solo seguridad o abuso</p>
            <p className="text-xs">Nobody in this company can see or change anything, including clocking in. / Nadie de la empresa ve ni cambia nada, ni siquiera fichar.</p>
            {org.lockedAt ? (
              <>
                <p className="text-xs">Locked {formatDate(org.lockedAt)}: {org.lockReason}</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => providerSetLocked(org.orgId, false), 'Unlocked. / Desbloqueada.')}>Unlock / Desbloquear</Button>
              </>
            ) : (
              <div className="space-y-2">
                <Input className="h-8" placeholder="Reason / Motivo" maxLength={300} value={lockReason} onChange={e => setLockReason(e.target.value)} />
                <Input className="h-8" placeholder={`Type the company name to confirm / Escribe "${org.name}" para confirmar`} value={lockConfirm} onChange={e => setLockConfirm(e.target.value)} />
                <Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10"
                  disabled={busy || lockReason.trim().length < 3 || lockConfirm.trim() !== org.name}
                  onClick={() => run(() => providerSetLocked(org.orgId, true, lockReason), 'Locked. / Bloqueada.')}>Lock company / Bloquear empresa</Button>
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
