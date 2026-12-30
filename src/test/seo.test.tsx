import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/lib/provider', () => ({ requestTrial: vi.fn() }));

import { Landing, Pricing } from '@/pages/Marketing';
import { setLang, getLang } from '@/i18n';
import { headHtml, jsonLd, pageSeo, sitemapXml, PATHS, SITE } from '@/lib/seo';
import { AMERICAS } from '@/lib/countries';

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/es" element={<Landing lang="es" />} />
      <Route path="/en" element={<Landing lang="en" />} />
      <Route path="/es/precios" element={<Pricing lang="es" />} />
      <Route path="/en/pricing" element={<Pricing lang="en" />} />
    </Routes>
  </MemoryRouter>,
);

describe('SEO of the public pages', () => {
  afterEach(() => { document.head.querySelectorAll('link[rel="canonical"], link[rel="alternate"]').forEach(n => n.remove()); });

  it('every page links its Spanish, English and x-default addresses', () => {
    const s = pageSeo('pricing', 'en', PATHS.pricing.en);
    expect(s.canonical).toBe(`${SITE}/en/pricing`);
    expect(s.alternates).toEqual([
      { hreflang: 'es', href: `${SITE}/es/precios` },
      { hreflang: 'en', href: `${SITE}/en/pricing` },
      { hreflang: 'x-default', href: `${SITE}/pricing` },
    ]);
    expect(pageSeo('home', 'es', '/').canonical).toBe(`${SITE}/`);
  });

  it('titles and descriptions fit search results and use the language of the page', () => {
    for (const page of ['home', 'pricing'] as const) for (const lang of ['es', 'en'] as const) {
      const s = pageSeo(page, lang, PATHS[page][lang]);
      expect(s.title.length).toBeLessThanOrEqual(70);
      expect(s.description.length).toBeLessThanOrEqual(165);
      expect(s.title).toContain('Trackly');
    }
    expect(pageSeo('home', 'es', '/es').description).toMatch(/América/);
    expect(pageSeo('home', 'en', '/en').description).toMatch(/Americas/);
  });

  it('structured data names the product, its price in USD and every country of the Americas', () => {
    const graph = (jsonLd('es') as { '@graph': Record<string, unknown>[] })['@graph'];
    const app = graph.find(g => g['@type'] === 'SoftwareApplication')!;
    expect((app.offers as { price: string; priceCurrency: string }).priceCurrency).toBe('USD');
    expect((app.areaServed as unknown[]).length).toBe(AMERICAS.length);
    expect(graph.some(g => g['@type'] === 'Organization' && g.url === 'https://geovannix.com/')).toBe(true);
    // no text can close the script tag
    expect(headHtml('home', 'es', '/es')).not.toMatch(/<\/script>[\s\S]*<\/script>/);
  });

  it('the sitemap lists the six public addresses with alternates, plus the legal pages', () => {
    const xml = sitemapXml('2027-01-01');
    for (const p of ['/', '/es', '/en', '/pricing', '/es/precios', '/en/pricing', '/terms', '/privacy', '/refunds']) {
      expect(xml).toContain(`<loc>${SITE}${p}</loc>`);
    }
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(6);
  });

  it('/en shows English, sets the page head, and its links stay in English', () => {
    act(() => setLang('es'));
    const { container } = at('/en');
    expect(container.textContent).toContain('What Trackly does');
    expect(container.textContent).toContain('Built for businesses across the Americas');
    expect(getLang()).toBe('en');
    expect(document.title).toContain('Time tracking');
    expect(document.documentElement.lang).toBe('en');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE}/en`);
    const hrefs = [...container.querySelectorAll('header a')].map(a => a.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining(['/en', '/en/pricing', '/es']));
  });

  it('/es/precios shows Spanish pricing and the ES | EN switch links to the English pricing page', () => {
    act(() => setLang('en'));
    const { container } = at('/es/precios');
    expect(getLang()).toBe('es');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE}/es/precios`);
    const en = [...container.querySelectorAll('header a')].find(a => a.textContent === 'EN');
    expect(en?.getAttribute('href')).toBe('/en/pricing');
  });

  it('/ keeps following the chosen language and declares itself as the canonical address', () => {
    act(() => setLang('en'));
    const { container } = at('/');
    expect(container.textContent).toContain('What Trackly does');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE}/`);
    expect(container.querySelector('header button[aria-pressed]')).toBeTruthy(); // the regular ES | EN toggle
  });
});
