import type { Lang } from '@/lib/legal';
import { PRICE } from '@/lib/pricing';
import { AMERICAS } from '@/lib/countries';

/**
 * Search and social metadata of the public pages (landing and pricing), used twice:
 * by scripts/prerender.mjs to write the static HTML that crawlers read, and in the browser to keep
 * the title, description and links right when people move between pages.
 *
 * Every page has one URL per language (/es, /en, /es/precios, /en/pricing) plus the old address
 * (/ and /pricing), which keeps following the browser language and is declared as x-default.
 */
export const SITE = 'https://trackly.geovannix.com';
export const OG_IMAGE = `${SITE}/og-image.png`;

export type MarketingPage = 'home' | 'pricing';
export const PATHS: Record<MarketingPage, Record<Lang | 'default', string>> = {
  home: { es: '/es', en: '/en', default: '/' },
  pricing: { es: '/es/precios', en: '/en/pricing', default: '/pricing' },
};

const META: Record<MarketingPage, Record<Lang, { title: string; description: string }>> = {
  home: {
    es: {
      title: 'Control de asistencia, horas y nómina para empresas | Trackly',
      description: `Control de horas, asistencia, permisos y estimación de nómina para pymes de toda América. Tu equipo marca desde el celular. Prueba gratis de ${PRICE.trialDays} días.`,
    },
    en: {
      title: 'Time tracking, attendance and payroll for small business | Trackly',
      description: `Time clock, attendance, leave and payroll estimates for small and mid-sized businesses across the Americas. Clock in from any phone. ${PRICE.trialDays}-day free trial.`,
    },
  },
  pricing: {
    es: {
      title: `Precios: ${PRICE.base} USD al mes más ${PRICE.seat} USD por persona | Trackly`,
      description: `Un precio claro en toda América: ${PRICE.base} USD al mes por empresa más ${PRICE.seat} USD por persona, o menos con el plan anual. ${PRICE.trialDays} días gratis, sin tarjeta.`,
    },
    en: {
      title: `Pricing: ${PRICE.base} USD a month plus ${PRICE.seat} USD per person | Trackly`,
      description: `One clear price across the Americas: ${PRICE.base} USD a month per company plus ${PRICE.seat} USD per person, or less on the yearly plan. ${PRICE.trialDays} days free, no card.`,
    },
  },
};

const OG_LOCALE: Record<Lang, string> = { es: 'es_LA', en: 'en_US' };

export interface PageSeo {
  lang: Lang;
  title: string;
  description: string;
  /** absolute URL of this address */
  canonical: string;
  /** hreflang → absolute URL, including x-default */
  alternates: { hreflang: string; href: string }[];
  ogLocale: string;
  ogLocaleAlternate: string;
}

/** `path` is the address being shown: a language URL or the x-default one. */
export function pageSeo(page: MarketingPage, lang: Lang, path: string): PageSeo {
  const p = PATHS[page];
  return {
    lang,
    ...META[page][lang],
    canonical: SITE + path,
    alternates: [
      { hreflang: 'es', href: SITE + p.es },
      { hreflang: 'en', href: SITE + p.en },
      { hreflang: 'x-default', href: SITE + p.default },
    ],
    ogLocale: OG_LOCALE[lang],
    ogLocaleAlternate: OG_LOCALE[lang === 'es' ? 'en' : 'es'],
  };
}

const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Structured data: the company behind it, the site, and the product with its price and the countries served. */
export function jsonLd(lang: Lang): object {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization', '@id': 'https://geovannix.com/#org', name: 'GeovanniX', url: 'https://geovannix.com/',
      },
      {
        '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Trackly', url: `${SITE}/`, inLanguage: ['es', 'en'],
        publisher: { '@id': 'https://geovannix.com/#org' },
      },
      {
        '@type': 'SoftwareApplication', '@id': `${SITE}/#app`, name: 'Trackly', url: `${SITE}/`,
        applicationCategory: 'BusinessApplication', applicationSubCategory: 'Time tracking and payroll',
        operatingSystem: 'Web, Android, iOS', inLanguage: ['es', 'en'], image: OG_IMAGE,
        description: META.home[lang].description,
        publisher: { '@id': 'https://geovannix.com/#org' },
        offers: {
          '@type': 'Offer', price: String(PRICE.base), priceCurrency: 'USD', url: SITE + PATHS.pricing[lang],
          description: lang === 'es'
            ? `${PRICE.base} USD al mes por empresa más ${PRICE.seat} USD por persona al mes.`
            : `${PRICE.base} USD a month per company plus ${PRICE.seat} USD per person a month.`,
        },
        areaServed: AMERICAS.map(c => ({ '@type': 'Country', name: c.name })),
      },
    ],
  };
}

/** The <head> tags for the static HTML. JSON-LD is escaped so no text can close the script tag. */
export function headHtml(page: MarketingPage, lang: Lang, path: string): string {
  const s = pageSeo(page, lang, path);
  const ld = JSON.stringify(jsonLd(lang)).replace(/</g, '\\u003c');
  return [
    `<title>${escAttr(s.title)}</title>`,
    `<meta name="description" content="${escAttr(s.description)}" />`,
    `<link rel="canonical" href="${s.canonical}" />`,
    ...s.alternates.map(a => `<link rel="alternate" hreflang="${a.hreflang}" href="${a.href}" />`),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Trackly" />`,
    `<meta property="og:url" content="${s.canonical}" />`,
    `<meta property="og:title" content="${escAttr(s.title)}" />`,
    `<meta property="og:description" content="${escAttr(s.description)}" />`,
    `<meta property="og:locale" content="${s.ogLocale}" />`,
    `<meta property="og:locale:alternate" content="${s.ogLocaleAlternate}" />`,
    `<meta property="og:image" content="${OG_IMAGE}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escAttr(s.title)}" />`,
    `<meta name="twitter:description" content="${escAttr(s.description)}" />`,
    `<meta name="twitter:image" content="${OG_IMAGE}" />`,
    `<script type="application/ld+json">${ld}</script>`,
  ].join('\n    ');
}

/** Every public page for the sitemap, with its language alternates. */
export function sitemapXml(lastmod: string): string {
  const legal = ['/terms', '/privacy', '/refunds'];
  const cluster = (page: MarketingPage) => {
    const p = PATHS[page];
    const alt = [`<xhtml:link rel="alternate" hreflang="es" href="${SITE}${p.es}"/>`, `<xhtml:link rel="alternate" hreflang="en" href="${SITE}${p.en}"/>`,
      `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE}${p.default}"/>`].join('');
    return [p.default, p.es, p.en].map(u => `  <url><loc>${SITE}${u}</loc><lastmod>${lastmod}</lastmod>${alt}</url>`);
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...cluster('home'), ...cluster('pricing'),
    ...legal.map(u => `  <url><loc>${SITE}${u}</loc><lastmod>${lastmod}</lastmod></url>`),
    '</urlset>', '',
  ].join('\n');
}

/** In the browser: keep title, description, canonical, hreflang and language in step with the page shown. */
export function applySeo(page: MarketingPage, lang: Lang, path: string): () => void {
  if (typeof document === 'undefined') return () => {};
  const s = pageSeo(page, lang, path);
  const head = document.head;
  const meta = (attr: 'name' | 'property', key: string, content: string) => {
    let el = head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); head.appendChild(el); }
    el.setAttribute('content', content);
  };
  document.title = s.title;
  document.documentElement.lang = lang;
  meta('name', 'description', s.description);
  meta('property', 'og:title', s.title);
  meta('property', 'og:description', s.description);
  meta('property', 'og:url', s.canonical);
  meta('property', 'og:locale', s.ogLocale);
  meta('name', 'twitter:title', s.title);
  meta('name', 'twitter:description', s.description);
  head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang]').forEach(n => n.remove());
  const link = (attrs: Record<string, string>) => {
    const el = document.createElement('link');
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    el.setAttribute('data-seo', '');
    head.appendChild(el);
  };
  link({ rel: 'canonical', href: s.canonical });
  s.alternates.forEach(a => link({ rel: 'alternate', hreflang: a.hreflang, href: a.href }));
  // leaving the public pages (sign-in, the app): drop the page-specific links
  return () => { head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang]').forEach(n => n.remove()); };
}
