import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { acceptTerms } from '@/lib/store';
import { CONTACT_EMAIL, TERMS_VERSION } from '@/lib/legal';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2 } from 'lucide-react';
import { useT } from '@/i18n';

/** Blocks the app until the person accepts the current Terms and Privacy Policy. */
export default function TermsGate({ onAccepted, onSignOut }: { onAccepted: () => void; onSignOut: () => void }) {
  const t = useT();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    setBusy(true); setError(null);
    try { await acceptTerms(TERMS_VERSION); onAccepted(); }
    catch { setError(t('terms.failed')); }
    finally { setBusy(false); }
  };

  return (
    <div className="max-w-md mx-auto stat-card space-y-4 mt-10">
      <h2 className="text-lg font-semibold">{t('terms.title')}</h2>
      <p className="text-sm text-muted-foreground">
        {t('terms.intro')}
      </p>
      <div className="flex gap-4 text-sm">
        <Link className="text-primary underline" to="/terms" target="_blank">{t('login.terms')}</Link>
        <Link className="text-primary underline" to="/privacy" target="_blank">{t('login.privacy')}</Link>
        <Link className="text-primary underline" to="/refunds" target="_blank">{t('login.refunds')}</Link>
      </div>
      <label className="flex items-start gap-2 text-sm cursor-pointer">
        <Checkbox checked={checked} onCheckedChange={v => setChecked(v === true)} className="mt-0.5" />
        <span>{t('terms.check')}</span>
      </label>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button className="flex-1" disabled={!checked || busy} onClick={accept}>
          {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} {t('terms.accept')}
        </Button>
        <Button variant="outline" onClick={onSignOut}>{t('common.signOut')}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{CONTACT_EMAIL}</p>
    </div>
  );
}
