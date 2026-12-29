import React, { useEffect, useState } from 'react';
import { MIN_PASSWORD_LENGTH, useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { KeyRound, Loader2 } from 'lucide-react';
import { useT } from '@/i18n';

export default function ChangePasswordDialog() {
  const { changePassword } = useAuth();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) { setCurrent(''); setNext(''); setConfirm(''); setError(null); setDone(false); }
  }, [open]);

  const submit = async () => {
    if (next !== confirm) { setError(t('reset.mismatch')); return; }
    setBusy(true);
    const err = await changePassword(current, next);
    setBusy(false);
    if (err) setError(err); else setDone(true);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" title={t('pw.change')} aria-label={t('pw.change')}><KeyRound className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('pw.change')}</DialogTitle></DialogHeader>
        {done ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t('pw.updated')}</p>
            <Button className="w-full" onClick={() => setOpen(false)}>{t('common.close')}</Button>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div><Label>{t('pw.current')}</Label><Input type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} /></div>
            <div>
              <Label>{t('reset.new')}</Label>
              <Input type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} />
              <p className="text-xs text-muted-foreground mt-1">{t('reset.minLength', { n: MIN_PASSWORD_LENGTH })}</p>
            </div>
            <div><Label>{t('pw.confirmNew')}</Label><Input type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} /></div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" onClick={submit} disabled={busy || !current || !next || !confirm}>
              {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} {t('pw.update')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
