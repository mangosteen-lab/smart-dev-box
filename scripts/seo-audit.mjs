#!/usr/bin/env node
/**
 * SEO audit of the prerendered build (.next/server/app). Run `npm run build`
 * first. Exits 1 when a critical check fails, so CI can gate on it.
 *
 *   npm run seo:audit
 *   npm run seo:audit -- --app-dir path/to/server/app   (e.g. an older build)
 *   npm run seo:audit -- --out report.md                (default .next/seo-audit-report.md)
 *   npm run seo:audit -- --base-url https://smartdevbox.com   (also check the live site)
 *
 * Only the build output and, with --base-url, the given site's public pages are read.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SITE = 'https://smartdevbox.com';
const BRAND = 'SmartDevBox';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const APP_DIR = opt('app-dir', '.next/server/app');
const OUT = opt('out', '.next/seo-audit-report.md');
const BASE_URL = opt('base-url', '');
const TODAY = new Date().toISOString().slice(0, 10);

if (!existsSync(join(APP_DIR, 'index.html'))) {
  console.error(`No build found in ${APP_DIR}. Run \`npm run build\` first.`);
  process.exit(2);
}

// ── Findings ────────────────────────────────────────────────────────────────
const findings = []; // { level: 'critical' | 'warning', check, detail }
const critical = (check, detail) => findings.push({ level: 'critical', check, detail });
const warning = (check, detail) => findings.push({ level: 'warning', check, detail });

// ── HTML helpers (Next's static output is regular enough for regexes) ──────
const decode = (s) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
const stripTags = (s) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const metaContent = (html, attr, name) => {
  const re = new RegExp(`<meta[^>]*${attr}="${name}"[^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  return tag ? decode(tag.match(/content="([^"]*)"/i)?.[1] ?? '') : null;
};

function parsePage(html) {
  const head = html.slice(0, html.indexOf('</head>') + 1 || undefined);
  const body = html.slice(html.indexOf('<body'));
  const visible = body
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<template[\s\S]*?<\/template>/gi, ' ');
  const h1s = [...body.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)];
  const hiddenH1 = h1s.filter((m) => /class="[^"]*\bsr-only\b/.test(m[0])).length;
  return {
    title: decode(head.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim(),
    description: metaContent(head, 'name', 'description'),
    canonical: head.match(/<link[^>]*rel="canonical"[^>]*href="([^"]*)"/i)?.[1] ?? null,
    robots: metaContent(head, 'name', 'robots'),
    ogImage: metaContent(head, 'property', 'og:image'),
    ogUrl: metaContent(head, 'property', 'og:url'),
    h1: h1s.map((m) => stripTags(m[1])),
    hiddenH1,
    links: [...body.matchAll(/<a\b[^>]*href="([^"]*)"/gi)].map((m) => decode(m[1])),
    words: stripTags(visible).split(' ').filter((w) => /\w/.test(w)).length,
    jsonLd: [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]),
  };
}

// ── Inventory of built pages ────────────────────────────────────────────────
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
const files = walk(APP_DIR);
const pathOf = (file) => {
  const rel = '/' + relative(APP_DIR, file).replace(/\\/g, '/').replace(/\.(html|body)$/, '');
  return rel === '/index' ? '/' : rel;
};
const htmlPages = new Map(); // path -> file
const otherRoutes = new Set(); // route handlers: sitemap.xml, robots.txt, images
for (const f of files) {
  if (f.endsWith('.html')) htmlPages.set(pathOf(f), f);
  else if (f.endsWith('.body')) otherRoutes.add(pathOf(f));
}
const publicFiles = existsSync('public') ? new Set(walk('public').map((f) => '/' + relative('public', f).replace(/\\/g, '/'))) : new Set();
const statusOf = (path) => {
  const meta = htmlPages.get(path)?.replace(/\.html$/, '.meta');
  if (!meta || !existsSync(meta)) return 200;
  try { return JSON.parse(readFileSync(meta, 'utf8')).status ?? 200; } catch { return 200; }
};
const isSpecial = (path) => path.startsWith('/_') || path.startsWith('/api/');

// ── Sitemap ─────────────────────────────────────────────────────────────────
const sitemapXml = readFileSync(join(APP_DIR, 'sitemap.xml.body'), 'utf8');
const entries = [...sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
  loc: m[1].match(/<loc>([^<]*)<\/loc>/)?.[1]?.trim() ?? '',
  lastmod: m[1].match(/<lastmod>([^<]*)<\/lastmod>/)?.[1]?.trim() ?? null,
}));
const toPath = (url) => (url === SITE ? '/' : url.slice(SITE.length));

if (entries.length === 0) critical('Sitemap', 'sitemap.xml has no <url> entries');
const seenLocs = new Set();
for (const { loc } of entries) {
  if (seenLocs.has(loc)) critical('Sitemap duplicates', loc);
  seenLocs.add(loc);
  if (!loc.startsWith(SITE)) critical('Sitemap URL origin', `${loc} is not on ${SITE}`);
  else if (/[?#]/.test(loc) || (loc !== SITE && loc.endsWith('/'))) critical('Sitemap URL form', `${loc} is not a canonical URL`);
  const path = toPath(loc);
  if (!htmlPages.has(path)) critical('Sitemap URL has no page', loc);
  else if (statusOf(path) !== 200) critical('Sitemap URL is not 200', `${loc} (${statusOf(path)})`);
}
const dated = entries.filter((e) => e.lastmod);
for (const { loc, lastmod } of dated) {
  if (!/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/.test(lastmod)) critical('lastmod format', `${loc}: ${lastmod}`);
  else if (lastmod.slice(0, 10) > TODAY) critical('lastmod in the future', `${loc}: ${lastmod}`);
}
const dateCounts = new Map();
for (const { lastmod } of dated) dateCounts.set(lastmod.slice(0, 10), (dateCounts.get(lastmod.slice(0, 10)) ?? 0) + 1);
const [topDate, topCount] = [...dateCounts].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
if (entries.length >= 20 && topCount / entries.length >= 0.5) {
  critical('lastmod looks generated', `${topCount} of ${entries.length} URLs share lastmod ${topDate}; use real modification dates or omit lastmod`);
}

// ── robots.txt and 404 ──────────────────────────────────────────────────────
const robots = existsSync(join(APP_DIR, 'robots.txt.body')) ? readFileSync(join(APP_DIR, 'robots.txt.body'), 'utf8') : '';
if (!robots) critical('robots.txt', 'missing');
if (/^\s*Disallow:\s*\/\s*$/im.test(robots)) critical('robots.txt', 'Disallow: / blocks the whole site');
if (!robots.includes(`Sitemap: ${SITE}/sitemap.xml`)) critical('robots.txt', 'does not reference the sitemap');
if (statusOf('/_not-found') !== 404) critical('404 page', `/_not-found is prerendered with status ${statusOf('/_not-found')}`);
const sitemapMeta = join(APP_DIR, 'sitemap.xml.meta');
if (existsSync(sitemapMeta)) {
  const cc = JSON.parse(readFileSync(sitemapMeta, 'utf8')).headers?.['cache-control'] ?? '';
  const maxAge = Number(cc.match(/s-maxage=(\d+)/)?.[1] ?? cc.match(/max-age=(\d+)/)?.[1] ?? 0);
  if (maxAge > 86400) warning('Sitemap caching', `cache-control "${cc}" lets crawlers see a stale sitemap for over a day`);
}

// ── Per-page checks ─────────────────────────────────────────────────────────
const sitemapPaths = new Set(entries.map((e) => toPath(e.loc)));
const pages = new Map();
for (const [path, file] of htmlPages) {
  if (isSpecial(path)) continue;
  pages.set(path, parsePage(readFileSync(file, 'utf8')));
}

const titles = new Map();
const canonicals = new Map();
for (const [path, p] of pages) {
  const inSitemap = sitemapPaths.has(path);
  const noindex = /noindex/i.test(p.robots ?? '');
  if (inSitemap && noindex) critical('noindex page in sitemap', path);
  if (!inSitemap && !noindex) warning('Indexable page missing from sitemap', path);
  if (!inSitemap) continue;

  const url = path === '/' ? SITE : SITE + path;
  if (!p.title) critical('Missing <title>', path);
  if (!p.description) critical('Missing meta description', path);
  if (!p.canonical) critical('Missing canonical', path);
  else if (p.canonical !== url) critical('Canonical mismatch', `${path} → ${p.canonical}`);
  if (p.ogUrl && p.ogUrl !== url) critical('og:url mismatch', `${path} → ${p.ogUrl}`);
  if (!p.ogImage) critical('Missing og:image', path);
  if (p.h1.length === 0) critical('Missing <h1>', path);
  if (p.h1.length > 1) warning('Multiple <h1>', `${path} (${p.h1.length})`);
  if (p.hiddenH1 > 0) warning('Visually hidden <h1>', path);
  const brandCount = p.title.split(BRAND).length - 1;
  if (brandCount > 1) critical('Brand repeated in title', `${path}: "${p.title}"`);
  if (p.title.length > 70) warning('Long title (>70 chars)', `${path} (${p.title.length})`);
  if (p.description && (p.description.length < 70 || p.description.length > 170)) {
    warning('Description length outside 70–170', `${path} (${p.description.length})`);
  }
  if (p.words < 150) warning('Thin page (<150 words in HTML)', `${path} (${p.words})`);
  for (const block of p.jsonLd) {
    try { JSON.parse(block); } catch { critical('Invalid JSON-LD', path); }
  }
  if (p.title) titles.set(p.title, [...(titles.get(p.title) ?? []), path]);
  if (p.description) canonicals.set(p.description, [...(canonicals.get(p.description) ?? []), path]);
}
for (const [title, paths] of titles) if (paths.length > 1) critical('Duplicate title', `"${title}": ${paths.join(', ')}`);
for (const [, paths] of canonicals) if (paths.length > 1) warning('Duplicate meta description', paths.join(', '));

// ── Internal links: broken targets and orphans ─────────────────────────────
const inbound = new Map([...sitemapPaths].map((p) => [p, 0]));
let internalLinkTotal = 0;
const linkResolves = (target) =>
  htmlPages.has(target) || otherRoutes.has(target) || publicFiles.has(target) || target.startsWith('/_next/');
for (const [from, p] of pages) {
  const seen = new Set();
  for (const href of p.links) {
    let target;
    if (href.startsWith(SITE)) target = href.slice(SITE.length) || '/';
    else if (href.startsWith('/') && !href.startsWith('//')) target = href;
    else continue;
    target = target.replace(/[?#].*$/, '') || '/';
    if (target.length > 1) target = target.replace(/\/$/, '');
    if (target.startsWith('/api/')) continue;
    internalLinkTotal++;
    if (!linkResolves(target)) critical('Broken internal link', `${from} → ${href}`);
    if (target !== from && !seen.has(target)) {
      seen.add(target);
      if (inbound.has(target)) inbound.set(target, inbound.get(target) + 1);
    }
  }
}
for (const [path, count] of inbound) if (count === 0 && path !== '/') critical('Orphan page (no inbound links)', path);

// ── Optional live checks ────────────────────────────────────────────────────
const live = [];
if (BASE_URL) {
  const base = BASE_URL.replace(/\/$/, '');
  const check = async (label, fn) => {
    try { live.push([label, await fn()]); } catch (e) { live.push([label, `failed: ${e.message}`]); critical(`Live: ${label}`, e.message); }
  };
  const get = (path, init) => fetch(base + path, { redirect: 'manual', headers: { 'user-agent': 'seo-audit' }, ...init });
  await check('GET /sitemap.xml', async () => {
    const r = await get('/sitemap.xml');
    const text = await r.text();
    const n = (text.match(/<url>/g) ?? []).length;
    if (r.status !== 200) throw new Error(`status ${r.status}`);
    if (n !== entries.length) warning('Live sitemap differs from build', `live ${n} URLs, build ${entries.length}`);
    return `200, ${n} URLs, cache-control: ${r.headers.get('cache-control') ?? '—'}`;
  });
  await check('GET /robots.txt', async () => {
    const r = await get('/robots.txt');
    if (r.status !== 200) throw new Error(`status ${r.status}`);
    return '200';
  });
  await check('Unknown URL returns 404', async () => {
    const r = await get('/tools/this-tool-does-not-exist-seo-audit');
    if (r.status !== 404) throw new Error(`status ${r.status}`);
    return '404';
  });
  await check('Trailing slash redirects', async () => {
    const r = await get('/tools/');
    return `${r.status} → ${r.headers.get('location') ?? '—'}`;
  });
  const sample = entries.filter((_, i) => i % Math.max(1, Math.floor(entries.length / 15)) === 0).slice(0, 15);
  await check(`Sample of ${sample.length} sitemap URLs`, async () => {
    const bad = [];
    for (const { loc } of sample) {
      const r = await get(toPath(loc));
      const html = await r.text();
      const canon = html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]*)"/i)?.[1];
      if (r.status !== 200 || canon !== loc) bad.push(`${loc} (${r.status}, canonical ${canon ?? 'none'})`);
    }
    if (bad.length) throw new Error(bad.join('; '));
    return 'all 200 with matching canonical';
  });
}

// ── Report ──────────────────────────────────────────────────────────────────
const sitemapPages = [...pages].filter(([path]) => sitemapPaths.has(path));
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
const toolPages = sitemapPages.filter(([path]) => /^\/tools\/[^/]+$/.test(path));
const stats = [
  ['Sitemap URLs', entries.length],
  ['  with lastmod', dated.length],
  ['  most common lastmod', topDate ? `${topDate} (${topCount})` : '—'],
  ['Built HTML pages (excluding /_ and /api)', pages.size],
  ['Internal links (total)', internalLinkTotal],
  ['Average internal links per sitemap page', avg(sitemapPages.map(([, p]) => p.links.filter((h) => h.startsWith('/')).length))],
  ['Average visible words per tool page', avg(toolPages.map(([, p]) => p.words))],
  ['Sitemap pages with og:image', sitemapPages.filter(([, p]) => p.ogImage).length],
  ['Pages with fewest inbound links', [...inbound].filter(([p]) => p !== '/').sort((a, b) => a[1] - b[1]).slice(0, 3).map(([p, n]) => `${p} (${n})`).join(', ')],
];
const crit = findings.filter((f) => f.level === 'critical');
const warn = findings.filter((f) => f.level === 'warning');
const group = (list) => {
  const by = new Map();
  for (const f of list) by.set(f.check, [...(by.get(f.check) ?? []), f.detail]);
  return [...by].map(([check, details]) =>
    `### ${check} (${details.length})\n\n` + details.slice(0, 25).map((d) => `- ${d}`).join('\n') +
    (details.length > 25 ? `\n- … and ${details.length - 25} more` : ''),
  ).join('\n\n');
};
const report = [
  `# SEO audit — ${TODAY}`,
  '',
  `Build: \`${APP_DIR}\`${BASE_URL ? ` · Live: ${BASE_URL}` : ''}`,
  '',
  `**${crit.length === 0 ? 'PASS' : 'FAIL'}** — ${crit.length} critical, ${warn.length} warnings`,
  '',
  '## Summary',
  '',
  '| Measure | Value |',
  '| --- | --- |',
  ...stats.map(([k, v]) => `| ${k} | ${v} |`),
  '',
  ...(live.length ? ['## Live checks', '', ...live.map(([k, v]) => `- **${k}:** ${v}`), ''] : []),
  '## Critical',
  '',
  crit.length ? group(crit) : 'None.',
  '',
  '## Warnings',
  '',
  warn.length ? group(warn) : 'None.',
  '',
].join('\n');
writeFileSync(OUT, report);

console.log(`SEO audit: ${crit.length === 0 ? 'PASS' : 'FAIL'} — ${crit.length} critical, ${warn.length} warnings`);
for (const [k, v] of stats) console.log(`  ${k}: ${v}`);
const counts = (list) => [...list.reduce((m, f) => m.set(f.check, (m.get(f.check) ?? 0) + 1), new Map())];
for (const [check, n] of counts(crit)) console.log(`  ✗ ${check}: ${n}`);
for (const [check, n] of counts(warn)) console.log(`  ! ${check}: ${n}`);
console.log(`Report: ${OUT}`);
process.exit(crit.length ? 1 : 0);
