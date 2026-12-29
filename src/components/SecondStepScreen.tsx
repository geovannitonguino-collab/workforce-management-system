import React, { useEffect, useState } from 'react';
import { listTotpFactors, TotpFactor, verifyTotp } from '@/lib/mfa';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, ShieldCheck } from 'lucide-react';
import LanguageToggle from '@/components/LanguageToggle';
import { CONTACT_EMAIL } from '@/lib/legal';
import { useT } from '@/i18n';

/** Shown after the password when the person has two-step verification on. */
export default function SecondStepScreen({ onVerified, onSignOut }: { onVerified: () => void; onSignOut: () => void }) {
  const t = useT();
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { listTotpFactors().then(f => setFactors(f.filter(x => x.verified))); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    // any of the person's devices may have produced the code
    for (const f of factors) {
      try { await verifyTotp(f.id, code); onVerified(); return; } catch { /* try the next device */ }
    }
    setError(t('second.invalid'));
    setBusy(false);
  };

  return (
    <div className="relative min-h-dvh flex items-center justify-center p-4">
      <LanguageToggle className="absolute top-4 right-4" />
      <form onSubmit={submit} className="stat-card w-full max-w-sm space-y-4">
        <h1 className="font-serif text-xl font-semibold flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /> {t('second.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('second.intro')}</p>
        <div className="space-y-1.5">
          <Label htmlFor="second-step">{t('second.code')}</Label>
          <Input id="second-step" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={8} value={code} onChange={e => setCode(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy || factors.length === 0 || code.replace(/\s/g, '').length < 6}>
          {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} {t('second.continue')}
        </Button>
        <p className="text-xs text-muted-foreground">
          {t('second.lost', { email: CONTACT_EMAIL })}
        </p>
        <button type="button" className="text-xs text-primary underline w-full text-center" onClick={onSignOut}>{t('common.signOut')}</button>
      </form>
    </div>
  );
}
