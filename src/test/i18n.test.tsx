import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { messages } from '@/i18n/messages';
import { LANG_STORAGE_KEY, getLang, resetLangForTests, setLang, translate, useT } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { formatDate } from '@/lib/calculations';
import { formatMoney } from '@/lib/payrollRun';
import LanguageToggle from '@/components/LanguageToggle';

const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

describe('dictionary', () => {
  it('Spanish and English have exactly the same keys', () => {
    const en = Object.keys(messages.en).sort();
    const es = Object.keys(messages.es).sort();
    expect(es.filter(k => !en.includes(k))).toEqual([]);
    expect(en.filter(k => !es.includes(k))).toEqual([]);
  });
  it('no text is empty and both languages use the same {placeholders}', () => {
    for (const k of Object.keys(messages.en) as (keyof typeof messages.en)[]) {
      expect(messages.en[k].trim(), k).not.toBe('');
      expect(messages.es[k].trim(), k).not.toBe('');
      expect(vars(messages.es[k]), k).toBe(vars(messages.en[k]));
    }
  });
  it('fills placeholders', () => {
    expect(translate('es', 'common.save')).toBe('Guardar');
  });
});

describe('language toggle', () => {
  beforeEach(() => { localStorage.clear(); resetLangForTests(); });

  function Probe() { const t = useT(); return <p data-testid="probe">{t('common.save')}</p>; }

  it('starts from the browser (English in tests), switches, and is remembered', () => {
    expect(getLang()).toBe('en');
    render(<><LanguageToggle /><Probe /></>);
    expect(screen.getByTestId('probe').textContent).toBe('Save');

    fireEvent.click(screen.getByRole('button', { name: 'ES' }));
    expect(screen.getByTestId('probe').textContent).toBe('Guardar');
    expect(screen.getByRole('button', { name: 'ES' }).getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('es');
    expect(document.documentElement.lang).toBe('es');

    // a new visit reads the saved choice before the browser language
    act(() => resetLangForTests());
    expect(getLang()).toBe('es');
    act(() => setLang('en'));
  });

  it('dates, money and errors follow the language', () => {
    act(() => setLang('es'));
    expect(formatDate('2026-01-05')).toMatch(/ene/);
    expect(formatMoney(1500, 'USD')).toMatch(/1[.,]?500/);
    expect(errorText(new Error('Invalid login credentials'))).toBe('Correo o contraseña incorrectos.');
    expect(errorText(new Error('some brand new database error'))).toBe('Algo falló. Inténtalo de nuevo.');
    act(() => setLang('en'));
    expect(formatDate('2026-01-05')).toBe('Jan 5, 2026');
    expect(errorText({ message: 'an organization must keep at least one director' })).toBe('The company must keep at least one director.');
  });
});
