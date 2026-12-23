/** @jest-environment node */
// Regression tests for sitemap, routing, metadata, internal links and analytics.
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import sitemap from '../app/sitemap';
import robots from '../app/robots';
import { TOOL_SEO_DATA, TOOL_SLUG_MAP } from '../lib/tools/seo-data';
import { ENGINEERING_RECIPES } from '../lib/recipes';
import { STATIC_ROUTES, getSiteRoutes, getSitemapEntries } from '../lib/seo/routes';
import { TOOL_CATEGORIES, categoriesForTool, primaryCategoryForTool } from '../lib/seo/categories';
import { GLOSSARY_TERMS } from '../lib/seo/glossary';
import { complementOf, relatedToolPages } from '../lib/seo/related';
import { buildPageMetadata } from '../lib/seo/metadata';
import { SITE_URL, absoluteUrl, isIsoDate, stripBrand } from '../lib/seo/site';
import { popularToolPages, recentlyAddedToolPages, POPULAR_TOOL_SLUGS } from '../lib/seo/featured';
import {
  ANALYTICS_EVENTS,
  DEDUPE_WINDOW_MS,
  errorCategoryFor,
  operationFor,
  resetAnalyticsForTests,
  sanitizeParams,
  track,
} from '../lib/analytics';

const ROOT = join(__dirname, '..');
const TODAY = new Date().toISOString().slice(0, 10);
/** The hardcoded fallback the old sitemap stamped on 161 URLs. */
const OLD_FALLBACK_DATES = ['2025-05-01', '2025-05-15'];

function pageFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...pageFiles(full));
    else if (name === 'page.tsx') out.push(full);
  }
  return out;
}

/** app/features/tools/page.tsx → /features/tools ; dynamic segments keep their [brackets]. */
function routeOf(file: string): string {
  const rel = relative(join(ROOT, 'app'), file).replace(/\\/g, '/').replace(/\/?page\.tsx$/, '');
  return rel ? `/${rel}` : '/';
}

describe('sitemap', () => {
  const entries = sitemap();

  test('is generated from the route registry', () => {
    expect(entries).toEqual(getSitemapEntries());
  });

  test('contains every published tool, recipe, category and glossary page', () => {
    const urls = new Set(entries.map((e) => e.url));
    for (const t of TOOL_SEO_DATA) expect(urls).toContain(`${SITE_URL}/tools/${t.slug}`);
    for (const r of ENGINEERING_RECIPES) expect(urls).toContain(`${SITE_URL}/recipes/${r.slug}`);
    for (const c of TOOL_CATEGORIES) expect(urls).toContain(`${SITE_URL}/tools/category/${c.slug}`);
    for (const g of GLOSSARY_TERMS) expect(urls).toContain(`${SITE_URL}/glossary/${g.slug}`);
    expect(urls).toContain(SITE_URL);
  });

  test('uses unique canonical HTTPS URLs', () => {
    const urls = entries.map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      expect(url.startsWith(`${SITE_URL}`)).toBe(true);
      expect(url).not.toMatch(/[?#]|\/$|\/\/.*\/\//);
      expect(url).not.toMatch(/^http:/);
    }
  });

  test('never lists API routes or the 404 page', () => {
    for (const e of entries) expect(e.url).not.toMatch(/\/api\/|not-found|_not-found/);
  });

  test('lastmod values are real dates, never placeholders or the build time', () => {
    for (const e of entries) {
      if (e.lastModified === undefined) continue;
      expect(typeof e.lastModified).toBe('string');
      const d = e.lastModified as string;
      expect(isIsoDate(d)).toBe(true);
      expect(d <= TODAY).toBe(true);
      expect(d >= '2026-05-06').toBe(true); // oldest reliable date in the repository's history
      expect(OLD_FALLBACK_DATES).not.toContain(d);
    }
  });

  test('does not stamp the current time on entries', () => {
    jest.useFakeTimers().setSystemTime(new Date('2031-03-04T05:06:07Z'));
    try {
      for (const e of sitemap()) expect(String(e.lastModified ?? '')).not.toMatch(/^2031/);
    } finally {
      jest.useRealTimers();
    }
  });

  test('no single lastmod date is shared by most pages (the old fallback bug)', () => {
    const counts = new Map<string, number>();
    for (const e of entries) if (e.lastModified) counts.set(String(e.lastModified), (counts.get(String(e.lastModified)) ?? 0) + 1);
    for (const n of counts.values()) expect(n / entries.length).toBeLessThan(0.5);
  });

  test('static routes match the page files exactly', () => {
    const files = pageFiles(join(ROOT, 'app')).map(routeOf);
    const staticFiles = files.filter((r) => !r.includes('['));
    const registered = [...STATIC_ROUTES.map((r) => r.path), ...GLOSSARY_TERMS.map((g) => `/glossary/${g.slug}`)];
    expect([...staticFiles].sort()).toEqual([...registered].sort());
    // Dynamic routes whose params come from the same data as the sitemap.
    expect(files).toEqual(expect.arrayContaining(['/tools/[slug]', '/recipes/[slug]', '/tools/category/[slug]']));
  });

  test('dynamic routes reject unknown params (real 404s)', () => {
    for (const f of ['app/tools/[slug]/page.tsx', 'app/recipes/[slug]/page.tsx', 'app/tools/category/[slug]/page.tsx']) {
      expect(readFileSync(join(ROOT, f), 'utf8')).toMatch(/export const dynamicParams = false/);
    }
  });
});

describe('robots.txt', () => {
  test('points at the canonical sitemap and keeps API routes out', () => {
    const r = robots();
    expect(r.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    expect(rules[0].allow).toBe('/');
    expect(rules[0].disallow).toBe('/api/');
  });
});

describe('content dates', () => {
  test('createdAt / updatedAt are valid and ordered', () => {
    for (const item of [...TOOL_SEO_DATA, ...ENGINEERING_RECIPES]) {
      if (item.createdAt) expect(isIsoDate(item.createdAt)).toBe(true);
      if (item.updatedAt) expect(isIsoDate(item.updatedAt)).toBe(true);
      if (item.createdAt && item.updatedAt) expect(item.createdAt <= item.updatedAt).toBe(true);
    }
  });
});

describe('titles and metadata', () => {
  test('stripBrand removes trailing brand suffixes only', () => {
    expect(stripBrand('How to X | SmartDevBox')).toBe('How to X');
    expect(stripBrand('How to X | SmartDevBox | SmartDevBox')).toBe('How to X');
    expect(stripBrand('Tool Guides — SmartDevBox')).toBe('Tool Guides');
    expect(stripBrand('SmartDevBox vs CyberChef')).toBe('SmartDevBox vs CyberChef');
  });

  test('page data never carries the brand suffix the layout adds', () => {
    for (const t of TOOL_SEO_DATA) expect(t.heading).toBe(stripBrand(t.heading));
    for (const r of ENGINEERING_RECIPES) expect(r.title).toBe(stripBrand(r.title));
    for (const c of TOOL_CATEGORIES) expect(c.title).toBe(stripBrand(c.title));
  });

  test('static page metadata titles do not repeat the brand', () => {
    for (const file of pageFiles(join(ROOT, 'app'))) {
      const src = readFileSync(file, 'utf8');
      const m = src.match(/^ {2}title: (?:\{ absolute: )?[`'](.*?)[`']/m);
      if (!m) continue;
      const isAbsolute = /^ {2}title: \{ absolute:/m.test(src) || /absoluteTitle: true/.test(src);
      const brandCount = (m[1].match(/SmartDevBox/g) ?? []).length + (isAbsolute ? 0 : 1);
      expect({ file: relative(ROOT, file), brandCount }).toEqual({ file: relative(ROOT, file), brandCount: 1 });
    }
  });

  test('buildPageMetadata sets canonical, OG image and indexing', () => {
    const md = buildPageMetadata({ title: 'Decode a JWT | SmartDevBox', description: 'd', path: '/recipes/x' });
    expect(md.title).toBe('Decode a JWT');
    expect(md.alternates?.canonical).toBe(`${SITE_URL}/recipes/x`);
    expect(JSON.stringify(md.openGraph)).toContain('/opengraph-image');
    expect(md.robots).toEqual({ index: true, follow: true });
    expect(absoluteUrl('/')).toBe(SITE_URL);
  });

  test('long titles drop the brand suffix instead of being truncated', () => {
    const long = 'Gzip Decompress Online — Decode Base64 Gzip, Zlib & Deflate';
    expect(buildPageMetadata({ title: long, description: 'd', path: '/x' }).title).toEqual({ absolute: long });
    expect(buildPageMetadata({ title: 'Short title', description: 'd', path: '/x' }).title).toBe('Short title');
  });

  test('tool headings, slugs and descriptions are unique', () => {
    const uniq = (xs: string[]) => new Set(xs).size === xs.length;
    expect(uniq(TOOL_SEO_DATA.map((t) => t.slug))).toBe(true);
    expect(uniq(TOOL_SEO_DATA.map((t) => t.heading))).toBe(true);
    expect(uniq(TOOL_SEO_DATA.map((t) => t.metaDescription))).toBe(true);
    expect(uniq(TOOL_CATEGORIES.map((c) => c.title))).toBe(true);
  });
});

describe('internal linking', () => {
  test('every tool page belongs to at least one category, and categories list real pages', () => {
    for (const t of TOOL_SEO_DATA) expect({ slug: t.slug, n: categoriesForTool(t.slug).length > 0 }).toEqual({ slug: t.slug, n: true });
    for (const c of TOOL_CATEGORIES) {
      expect(new Set(c.toolSlugs).size).toBe(c.toolSlugs.length);
      for (const s of c.toolSlugs) expect({ category: c.slug, slug: s, exists: TOOL_SLUG_MAP.has(s) }).toEqual({ category: c.slug, slug: s, exists: true });
      for (const g of c.glossarySlugs) expect(GLOSSARY_TERMS.map((x) => x.slug)).toContain(g);
    }
  });

  test('every tool page has a primary category for its breadcrumb', () => {
    for (const t of TOOL_SEO_DATA) expect(primaryCategoryForTool(t.slug)).toBeDefined();
  });

  test('glossary entries point at real tool pages', () => {
    for (const g of GLOSSARY_TERMS) for (const s of g.toolSlugs) expect({ g: g.slug, s, ok: TOOL_SLUG_MAP.has(s) }).toEqual({ g: g.slug, s, ok: true });
  });

  test('recipe links point at real pages', () => {
    const paths = new Set(getSiteRoutes().map((r) => r.path));
    for (const r of ENGINEERING_RECIPES) for (const l of r.relatedLinks) expect({ r: r.slug, href: l.href, ok: paths.has(l.href) }).toEqual({ r: r.slug, href: l.href, ok: true });
  });

  test('complementary operations are found in both directions', () => {
    const pairs: Array<[string, string]> = [
      ['lz-string-compress', 'lz-string-decompress'],
      ['gzip-compress', 'gzip-decompress'],
      ['base64-encoder', 'base64-decoder'],
      ['json-to-yaml', 'yaml-to-json'],
      ['plantuml-encoder', 'plantuml-decoder'],
      ['drawio-encoder', 'drawio-decoder'],
      ['php-serialize', 'php-unserialize'],
      ['json-escape', 'json-unescape'],
    ];
    for (const [a, b] of pairs) {
      expect(complementOf(a)?.slug).toBe(b);
      expect(complementOf(b)?.slug).toBe(a);
    }
    expect(complementOf('regex-tester')).toBeUndefined();
  });

  test('related tools are real, distinct and never the page itself', () => {
    for (const t of TOOL_SEO_DATA) {
      const related = relatedToolPages(t);
      expect(related.length).toBeGreaterThanOrEqual(1);
      expect(related.map((r) => r.slug)).not.toContain(t.slug);
      expect(new Set(related.map((r) => r.slug)).size).toBe(related.length);
    }
  });

  test('every tool page receives related-tool links from other tool pages', () => {
    const inbound = new Map<string, number>();
    for (const t of TOOL_SEO_DATA) for (const r of relatedToolPages(t)) inbound.set(r.slug, (inbound.get(r.slug) ?? 0) + 1);
    const orphans = TOOL_SEO_DATA.filter((t) => !inbound.get(t.slug)).map((t) => t.slug);
    expect(orphans).toEqual([]);
  });

  test('featured lists contain only published pages', () => {
    expect(popularToolPages().map((t) => t.slug)).toEqual(POPULAR_TOOL_SLUGS);
    const recent = recentlyAddedToolPages(10);
    expect(recent.length).toBeGreaterThan(0);
    for (let i = 1; i < recent.length; i++) expect(recent[i - 1].createdAt! >= recent[i].createdAt!).toBe(true);
  });
});

describe('analytics', () => {
  type W = { dataLayer?: unknown[]; gtag?: jest.Mock };
  const g = globalThis as unknown as { window?: W; navigator?: unknown };
  let sent: unknown[][];

  beforeEach(() => {
    resetAnalyticsForTests();
    sent = [];
    g.window = { gtag: jest.fn((...args: unknown[]) => sent.push(args)) };
  });
  afterEach(() => {
    delete g.window;
  });

  test('drops unknown parameters and anything that is not identifier-shaped', () => {
    const clean = sanitizeParams({
      tool_id: 'base64-decode',
      surface: 'tool_page',
      operation: 'decode',
      input: 'eyJhbGciOiJIUzI1NiJ9.secret.payload',
      output: 'hello',
      error_category: 'Unexpected token } in JSON at position 4',
      target_tool: 'password=hunter2 ',
      example_index: 2,
      candidate_count: -1,
    });
    expect(clean).toEqual({ tool_id: 'base64-decode', surface: 'tool_page', operation: 'decode', example_index: 2 });
  });

  test('sends only sanitized params and de-duplicates repeats', () => {
    expect(track('tool_run', { tool_id: 'json-formatter', surface: 'home' }, 1000)).toBe(true);
    expect(track('tool_run', { tool_id: 'json-formatter', surface: 'home' }, 1000 + DEDUPE_WINDOW_MS - 1)).toBe(false);
    expect(track('tool_run', { tool_id: 'json-formatter', surface: 'home' }, 1000 + DEDUPE_WINDOW_MS + 1)).toBe(true);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toEqual(['event', 'tool_run', { tool_id: 'json-formatter', surface: 'home' }]);
  });

  test('rejects unknown events and is a no-op without a window', () => {
    expect(track('page_scrape' as never, {})).toBe(false);
    delete g.window;
    expect(track('tool_run', { tool_id: 'x' })).toBe(false);
  });

  test('payloads never contain user text', () => {
    const secret = '{"password":"hunter2","token":"eyJabc.def.ghi"}';
    track('tool_error', { tool_id: secret, error_category: errorCategoryFor({ error: secret }), surface: 'tool_page' }, 5000);
    expect(JSON.stringify(sent)).not.toContain('hunter2');
    expect(JSON.stringify(sent)).not.toContain('eyJabc');
  });

  test('event list is the predefined set', () => {
    expect([...ANALYTICS_EVENTS].sort()).toEqual([
      'auto_detect_failure', 'auto_detect_success', 'copy_result', 'download_result', 'example_loaded',
      'related_tool_click', 'tool_error', 'tool_run', 'tool_success',
    ]);
  });

  test('error and operation categories', () => {
    expect(errorCategoryFor({ emptyInput: true })).toBe('empty_input');
    expect(errorCategoryFor({ thrown: true })).toBe('runtime_exception');
    expect(errorCategoryFor({ error: 'Unknown tool: x' })).toBe('unknown_tool');
    expect(errorCategoryFor({ error: 'Brotli is not supported in this browser' })).toBe('unsupported_input');
    expect(errorCategoryFor({ error: 'Invalid JSON at line 2' })).toBe('invalid_input');
    expect(operationFor('gzip-decompress')).toBe('decompress');
    expect(operationFor('lz-string-compress')).toBe('compress');
    expect(operationFor('json-to-yaml')).toBe('convert');
    expect(operationFor('totp-generator')).toBe('generate');
    expect(operationFor('base64-decode')).toBe('decode');
  });
});
