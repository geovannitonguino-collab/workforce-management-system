import React from 'react';
import { useLang, useT } from '@/i18n';

/** Small ES | EN switch. The choice is kept in this browser. */
export default function LanguageToggle({ className = '' }: { className?: string }) {
  const [lang, setLang] = useLang();
  const t = useT();
  return (
    <div role="group" aria-label={t('lang.label')} className={`inline-flex items-center rounded-full border border-border/60 bg-muted/60 p-0.5 text-xs font-semibold ${className}`}>
      {(['es', 'en'] as const).map(l => (
        <button key={l} type="button" lang={l} aria-pressed={lang === l} title={t(l === 'es' ? 'lang.es' : 'lang.en')}
          onClick={() => setLang(l)}
          className={`rounded-full px-2.5 py-1 transition-colors ${lang === l ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
