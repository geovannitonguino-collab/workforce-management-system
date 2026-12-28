import React, { useCallback, useEffect, useState } from 'react';
import { listTotpFactors, removeTotp, startTotpEnrollment, TotpFactor, verifyTotp } from '@/lib/mfa';
import { formatDate } from '@/lib/calculations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Loader2, ShieldCheck, Trash2 } from 'lucide-react';

/** Optional two-step verification with an authenticator app. Recommended for directors, required for nobody. */
export default function TwoFactorDialog({ recommended }: { recommended: boolean }) {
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
    catch { setError('Could not start the setup. Try again. / No se pudo iniciar la configuración. Inténtalo de nuevo.'); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!enroll) return;
    setBusy(true); setError(null);
    try { await verifyTotp(enroll.factorId, code); setEnroll(null); setCode(''); await load(); }
    catch { setError('That code is not valid. Check the time on your phone and try again. / Ese código no es válido.'); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    setBusy(true); setError(null);
    try { await removeTotp(id); setRemoving(null); await load(); }
    catch { setError('Could not remove it. Sign out, sign in again with your code, and retry. / No se pudo quitar.'); }
    finally { setBusy(false); }
  };

  const on = factors.length > 0;
  const label = 'Two-step verification / Verificación en dos pasos';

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
            After your password, Trackly asks for a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password…).
            {' '}Después de la contraseña, Trackly pide un código de 6 dígitos de una app autenticadora en tu teléfono.
          </p>
          {recommended && !on && (
            <p className="rounded-lg border border-secondary/50 bg-accent/50 p-3">
              Recommended for directors: your account can see the whole company. / Recomendado para directores: tu cuenta ve toda la empresa.
            </p>
          )}

          {factors.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold text-success">On / Activada</p>
              {factors.map(f => (
                <div key={f.id} className="flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2">
                  <span className="flex-1">{f.name} · {formatDate(f.createdAt)}</span>
                  {removing === f.id ? (
                    <>
                      <Button size="sm" variant="outline" className="h-7 text-destructive" disabled={busy} onClick={() => remove(f.id)}>Yes, remove / Sí, quitar</Button>
                      <Button size="sm" variant="ghost" className="h-7" onClick={() => setRemoving(null)}>Cancel / Cancelar</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive" aria-label="Remove / Quitar" onClick={() => setRemoving(f.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  )}
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                Tip: add a second device (for example a tablet or a password manager) so you can still sign in if you lose your phone.
                {' '}Consejo: agrega un segundo dispositivo por si pierdes el teléfono.
              </p>
            </div>
          )}

          {enroll ? (
            <div className="space-y-3">
              <p>1. Scan this code with your authenticator app. / Escanea este código con tu app autenticadora.</p>
              <img src={enroll.qr} alt="QR code / Código QR" className="h-44 w-44 rounded-lg border border-border bg-white p-2" />
              <p className="text-xs text-muted-foreground break-all">Or type this key / O escribe esta clave: <span className="font-mono">{enroll.secret}</span></p>
              <div>
                <Label htmlFor="mfa-code">2. Enter the 6-digit code / Escribe el código de 6 dígitos</Label>
                <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={e => setCode(e.target.value)} />
              </div>
              <Button className="w-full" disabled={busy || code.replace(/\s/g, '').length < 6} onClick={confirm}>
                {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Turn on / Activar
              </Button>
            </div>
          ) : (
            <Button className="w-full" variant={on ? 'outline' : 'default'} disabled={busy} onClick={start}>
              {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              {on ? 'Add another device / Agregar otro dispositivo' : 'Turn on two-step verification / Activar verificación en dos pasos'}
            </Button>
          )}
          {error && <p className="text-destructive">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
