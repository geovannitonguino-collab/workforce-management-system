// Runs after `vite build`. Writes a static HTML file for each public page (landing and pricing, in
// Spanish, English and the browser-language address) plus sitemap.xml. The plain app shell is kept
// as dist/app.html, which vercel.json serves for every other address (sign-in, the app, legal pages).
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const DIST = 'dist';
const shell = readFileSync(join(DIST, 'index.html'), 'utf8');
copyFileSync(join(DIST, 'index.html'), join(DIST, 'app.html'));

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
let pages, sitemapXml;
try {
  ({ pages, sitemapXml } = await vite.ssrLoadModule('/src/prerender.tsx'));
  pages = pages();
} finally {
  await vite.close();
}

// tags of the shell that each page replaces with its own
const OWN = [
  /\s*<title>[\s\S]*?<\/title>/g,
  /\s*<meta name="description"[^>]*>/g,
  /\s*<meta property="og:[^"]*"[^>]*>/g,
  /\s*<meta name="twitter:[^"]*"[^>]*>/g,
];

// a signed-in person opening / should not see the landing page flash before the app loads
const SESSION_HINT = '<script src="/session-hint.js"></script>\n    <style>.signed-in [data-prerendered]{display:none}</style>';

for (const p of pages) {
  let html = shell.replace(/<html lang="[^"]*">/, `<html lang="${p.lang}">`);
  for (const re of OWN) html = html.replace(re, '');
  const extra = p.path === '/' ? `\n    ${SESSION_HINT}` : '';
  html = html.replace('</head>', `    ${p.head}${extra}\n  </head>`);
  if (!html.includes('<div id="root"></div>')) throw new Error('prerender: #root not found in dist/index.html');
  html = html.replace('<div id="root"></div>', `<div id="root"><div data-prerendered>${p.body}</div></div>`);
  const file = p.path === '/' ? join(DIST, 'index.html') : join(DIST, p.path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  console.log(`prerender: ${p.path} (${p.lang}) ${Math.round(html.length / 1024)} KB`);
}

writeFileSync(join(DIST, 'sitemap.xml'), sitemapXml(new Date().toISOString().slice(0, 10)));
console.log('prerender: sitemap.xml');
