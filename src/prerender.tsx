// Build-time only (scripts/prerender.mjs): renders the public pages to HTML so crawlers and link
// previews see the real content without running JavaScript. Never imported by the app.
import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { Landing, Pricing } from '@/pages/Marketing';
import { setLang } from '@/i18n';
import { PATHS, headHtml, sitemapXml, type MarketingPage } from '@/lib/seo';
import type { Lang } from '@/lib/legal';

export interface PrerenderedPage {
  /** address, e.g. /es/precios */
  path: string;
  lang: Lang;
  head: string;
  body: string;
}

const render = (page: MarketingPage, lang: Lang, path: string, fixed?: Lang): PrerenderedPage => {
  setLang(lang);
  const Page = page === 'home' ? Landing : Pricing;
  const body = renderToString(<StaticRouter location={path}><Page lang={fixed} /></StaticRouter>);
  return { path, lang, head: headHtml(page, lang, path), body };
};

/** The x-default addresses (/ and /pricing) are written in Spanish, the language of most of the continent. */
export function pages(): PrerenderedPage[] {
  const out: PrerenderedPage[] = [];
  for (const page of ['home', 'pricing'] as const) {
    out.push(render(page, 'es', PATHS[page].default));
    for (const lang of ['es', 'en'] as const) out.push(render(page, lang, PATHS[page][lang], lang));
  }
  return out;
}

export { sitemapXml };
