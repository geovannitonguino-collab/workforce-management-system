import React, { useState } from 'react';
import { MIN_PASSWORD_LENGTH, useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import LanguageToggle from '@/components/LanguageToggle';
import { useT } from '@/i18n';

/** Shown after the user opens the link from the password-recovery email. */
export default function ResetPassword() {
  const { setNewPassword, signOut } = useAuth();
  const t = useT();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== confirm) { setError(t('reset.mismatch')); return; }
    setBusy(true);
    setError(await setNewPassword(pw));
    setBusy(false);
  };

  return (
    <div className="relative min-h-screen bg-background flex items-center justify-center p-4">
      <LanguageToggle className="absolute top-4 right-4" />
      <form onSubmit={submit} className="stat-card w-full max-w-sm space-y-4">
        <h1 className="text-lg font-semibold">{t('reset.title')}</h1>
        <div className="space-y-1.5">
          <Label htmlFor="new-pw">{t('reset.new')}</Label>
          <Input id="new-pw" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH}
            value={pw} onChange={e => setPw(e.target.value)} />
          <p className="text-xs text-muted-foreground">{t('reset.minLength', { n: MIN_PASSWORD_LENGTH })}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm-pw">{t('reset.confirm')}</Label>
          <Input id="confirm-pw" type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t('reset.save')}
        </Button>
        <button type="button" className="text-xs text-primary underline w-full text-center" onClick={signOut}>
          {t('common.cancel')}
        </button>
      </form>
    </div>
  );
}
