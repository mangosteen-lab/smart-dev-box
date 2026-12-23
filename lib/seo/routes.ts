/**
 * The public, indexable routes of the site — the single list that
 * app/sitemap.ts, the SEO audit and the tests read.
 *
 * Dynamic routes come from the same data their generateStaticParams() use
 * (TOOL_SEO_DATA, ENGINEERING_RECIPES, TOOL_CATEGORIES), so a newly added tool,
 * recipe or category is in the sitemap automatically. Static pages are listed
 * below; `__tests__/seo.test.ts` fails if an app/** /page.tsx is missing from
 * this list or listed without a page file.
 *
 * lastmod policy: `updatedAt` is the date of the last significant content
 * change. When it is not known the entry has no lastmod — never the build time
 * and never a shared placeholder date.
 */
import { TOOL_SEO_DATA } from '../tools/seo-data';
import { ENGINEERING_RECIPES } from '../recipes';
import { GLOSSARY_TERMS } from './glossary';
import { TOOL_CATEGORIES, categoryPath } from './categories';
import { absoluteUrl } from './site';

export type RouteKind = 'home' | 'index' | 'feature' | 'comparison' | 'glossary' | 'category' | 'tool' | 'recipe';

export interface SiteRoute {
  path: string;
  kind: RouteKind;
  /** YYYY-MM-DD of the last significant content change; omitted when unknown. */
  updatedAt?: string;
}

/** Category pages were introduced with the category architecture. */
export const CATEGORY_PAGES_UPDATED_AT = '2026-12-23';

/**
 * Non-dynamic pages. Dates come from git history after the 2026-07-09 history
 * import (or, for a few pages, the date previously curated by hand in the old
 * sitemap). Pages whose last change predates the import have no reliable
 * date and so no lastmod.
 */
export const STATIC_ROUTES: SiteRoute[] = [
  { path: '/', kind: 'home', updatedAt: '2026-12-23' },
  { path: '/tools', kind: 'index', updatedAt: '2026-12-23' },
  { path: '/recipes', kind: 'index', updatedAt: '2026-06-03' },
  { path: '/features/tools', kind: 'feature', updatedAt: '2026-12-21' },
  { path: '/features/auto-detection', kind: 'feature' },
  { path: '/features/smart-extract', kind: 'feature' },
  { path: '/features/compare', kind: 'feature' },
  { path: '/features/plugins', kind: 'feature' },
  { path: '/features/privacy', kind: 'feature' },
  { path: '/vs/cyberchef', kind: 'comparison' },
  { path: '/vs/jwt-io', kind: 'comparison' },
  { path: '/vs/jsonlint', kind: 'comparison', updatedAt: '2026-06-04' },
  { path: '/vs/transform-tools', kind: 'comparison', updatedAt: '2026-06-04' },
  { path: '/alternatives/cyberchef', kind: 'comparison', updatedAt: '2026-06-04' },
  { path: '/alternatives/base64decode-org', kind: 'comparison' },
];

export function toolPath(slug: string): string {
  return `/tools/${slug}`;
}

export function recipePath(slug: string): string {
  return `/recipes/${slug}`;
}

export function glossaryPath(slug: string): string {
  return `/glossary/${slug}`;
}

/** Every indexable route, in sitemap order. */
export function getSiteRoutes(): SiteRoute[] {
  return [
    ...STATIC_ROUTES,
    ...TOOL_CATEGORIES.map((c) => ({ path: categoryPath(c.slug), kind: 'category' as const, updatedAt: CATEGORY_PAGES_UPDATED_AT })),
    ...GLOSSARY_TERMS.map((g) => ({ path: glossaryPath(g.slug), kind: 'glossary' as const, updatedAt: g.updatedAt })),
    ...TOOL_SEO_DATA.map((t) => ({ path: toolPath(t.slug), kind: 'tool' as const, updatedAt: t.updatedAt })),
    ...ENGINEERING_RECIPES.map((r) => ({ path: recipePath(r.slug), kind: 'recipe' as const, updatedAt: r.updatedAt })),
  ];
}

export interface SitemapEntry {
  url: string;
  lastModified?: string;
}

/** Sitemap entries: canonical HTTPS URLs, de-duplicated, lastmod only when known. */
export function getSitemapEntries(): SitemapEntry[] {
  const seen = new Set<string>();
  const out: SitemapEntry[] = [];
  for (const route of getSiteRoutes()) {
    const url = absoluteUrl(route.path);
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(route.updatedAt ? { url, lastModified: route.updatedAt } : { url });
  }
  return out;
}
