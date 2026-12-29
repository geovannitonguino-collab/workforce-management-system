import React, { useCallback, useEffect, useState } from 'react';
import { listTotpFactors, removeTotp, startTotpEnrollment, TotpFactor, verifyTotp } from '@/lib/mfa';
import { formatDate } from '@/lib/calculations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { useT } from '@/i18n';

/** Optional two-step verification with an authenticator app. Recommended for directors, required for nobody. */
export default function TwoFactorDialog({ recommended }: { recommended: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [enroll, setEnroll] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => setFactors((await listTotpFactors()).filter(f => f.verified)), []);
  useEffect(() => { if (open) { load(); setError(null); } }, [open, load]);

  // a half-finished setup is discarded when the dialog closes
  const close = async (o: boolean) => {
    if (!o && enroll) { try { await removeTotp(enroll.factorId); } catch { /* it expires on its own */ } setEnroll(null); setCode(''); }
    setOpen(o);
  };

  const start = async () => {
    setBusy(true); setError(null);
    try { setEnroll(await startTotpEnrollment(`Trackly ${factors.length + 1}`)); }
    catch { setError(t('mfa.startFailed')); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!enroll) return;
    setBusy(true); setError(null);
    try { await verifyTotp(enroll.factorId, code); setEnroll(null); setCode(''); await load(); }
    catch { setError(t('mfa.badCode')); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    setBusy(true); setError(null);
    try { await removeTotp(id); setRemoving(null); await load(); }
    catch { setError(t('mfa.removeFailed')); }
    finally { setBusy(false); }
  };

  const on = factors.length > 0;
  const label = t('mfa.label');

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="relative" title={label} aria-label={label}>
          <ShieldCheck className={`h-4 w-4 ${on ? 'text-success' : ''}`} />
          {recommended && !on && <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-warning" aria-hidden />}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{label}</DialogTitle></DialogHeader>
        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            {t('mfa.intro')}
          </p>
          {recommended && !on && (
            <p className="rounded-lg border border-secondary/50 bg-accent/50 p-3">
              {t('mfa.recommended')}
            </p>
          )}

          {factors.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold text-success">{t('mfa.on')}</p>
              {factors.map(f => (
                <div key={f.id} className="flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2">
                  <span className="flex-1">{f.name} · {formatDate(f.createdAt)}</span>
                  {removing === f.id ? (
                    <>
                      <Button size="sm" variant="outline" className="h-7 text-destructive" disabled={busy} onClick={() => remove(f.id)}>{t('mfa.yesRemove')}</Button>
                      <Button size="sm" variant="ghost" className="h-7" onClick={() => setRemoving(null)}>{t('common.cancel')}</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive" aria-label={t('mfa.remove')} onClick={() => setRemoving(f.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  )}
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                {t('mfa.tip')}
              </p>
            </div>
          )}

          {enroll ? (
            <div className="space-y-3">
              <p>{t('mfa.scan')}</p>
              <img src={enroll.qr} alt={t('mfa.qr')} className="h-44 w-44 rounded-lg border border-border bg-white p-2" />
              <p className="text-xs text-muted-foreground break-all">{t('mfa.orKey')} <span className="font-mono">{enroll.secret}</span></p>
              <div>
                <Label htmlFor="mfa-code">{t('mfa.enterCode')}</Label>
                <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={e => setCode(e.target.value)} />
              </div>
              <Button className="w-full" disabled={busy || code.replace(/\s/g, '').length < 6} onClick={confirm}>
                {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} {t('mfa.turnOn')}
              </Button>
            </div>
          ) : (
            <Button className="w-full" variant={on ? 'outline' : 'default'} disabled={busy} onClick={start}>
              {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              {on ? t('mfa.addDevice') : t('mfa.turnOnFull')}
            </Button>
          )}
          {error && <p className="text-destructive">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
