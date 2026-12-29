import { useMemo, useSyncExternalStore } from 'react';
import { messages, type MessageKey } from './messages';

/**
 * Interface language. Starts from the browser (es-* gives Spanish, anything else English), the person can
 * change it with the ES | EN toggle, and the choice is kept in localStorage. Nothing is stored in the database.
 */
export type Lang = 'es' | 'en';
export type { MessageKey };
export type Vars = Record<string, string | number>;

export const LANG_STORAGE_KEY = 'trackly.lang';

function browserLang(): Lang {
  const nav = typeof navigator !== 'undefined' ? navigator.language ?? '' : '';
  return nav.toLowerCase().startsWith('es') ? 'es' : 'en';
}

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'es' || saved === 'en') return saved;
  } catch { /* storage blocked: follow the browser */ }
  return browserLang();
}

let current: Lang = initialLang();
const listeners = new Set<() => void>();

export const getLang = (): Lang => current;

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  try { localStorage.setItem(LANG_STORAGE_KEY, lang); } catch { /* not kept, still applied */ }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach(fn => fn());
}

/** Tests only: start again from storage and the browser. */
export function resetLangForTests(): void {
  current = initialLang();
  listeners.forEach(fn => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Locale for Intl: neutral Latin American Spanish or US English. */
export const localeOf = (lang: Lang) => (lang === 'es' ? 'es-419' : 'en-US');
export const currentLocale = () => localeOf(current);

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export type T = (key: MessageKey, vars?: Vars) => string;

export function translate(lang: Lang, key: MessageKey, vars?: Vars): string {
  return fill(messages[lang][key] ?? messages.en[key] ?? key, vars);
}

/** For code outside components (helpers, error mapping): uses the language in force right now. */
export const tr: T = (key, vars) => translate(current, key, vars);

export function useLang(): [Lang, (l: Lang) => void] {
  const lang = useSyncExternalStore(subscribe, getLang, getLang);
  return [lang, setLang];
}

/** `const t = useT(); t('login.title')`. The component re-renders when the language changes. */
export function useT(): T {
  const [lang] = useLang();
  return useMemo<T>(() => (key, vars) => translate(lang, key, vars), [lang]);
}

if (typeof document !== 'undefined') document.documentElement.lang = current;
