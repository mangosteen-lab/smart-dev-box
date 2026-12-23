/**
 * Internal-link graph between tool pages, derived from existing metadata:
 * the reverse operation (encode ↔ decode, compress ↔ decompress, A-to-B ↔
 * B-to-A), the hand-picked `relatedToolIds`, then siblings from the primary
 * category. No page needs per-page link maintenance to be linked.
 */
import { TOOL_SEO_DATA, TOOL_SEO_MAP, TOOL_SLUG_MAP, type ToolSeoData } from '../tools/seo-data';
import { primaryCategoryForTool } from './categories';

const EXPLICIT_PAIRS: Array<[string, string]> = [
  ['google-authenticator-export-decoder', 'google-authenticator-import-generator'],
  ['source-map-decoder', 'base64-vlq-encoder'],
  ['xml-formatter', 'xml-minifier'],
  ['css-formatter', 'css-minifier'],
  ['javascript-formatter', 'javascript-minifier'],
  ['uuid-generator', 'uuid-hex-converter'],
];

const SUFFIX_SWAPS: Array<[RegExp, string]> = [
  [/-decoder$/, '-encoder'], [/-encoder$/, '-decoder'],
  [/-decode$/, '-encode'], [/-encode$/, '-decode'],
  [/-decompress$/, '-compress'], [/-compress$/, '-decompress'],
  [/-unescape$/, '-escape'], [/-escape$/, '-unescape'],
  [/-unserialize$/, '-serialize'], [/-serialize$/, '-unserialize'],
];

function candidates(slug: string): string[] {
  const out: string[] = [];
  for (const [a, b] of EXPLICIT_PAIRS) {
    if (slug === a) out.push(b);
    if (slug === b) out.push(a);
  }
  for (const [re, rep] of SUFFIX_SWAPS) if (re.test(slug)) out.push(slug.replace(re, rep));
  const m = slug.match(/^(.+)-to-(.+)$/);
  if (m) out.push(`${m[2]}-to-${m[1]}`);
  return out;
}

/** The page for the inverse operation, if one is published. */
export function complementOf(slug: string): ToolSeoData | undefined {
  for (const c of candidates(slug)) {
    const page = TOOL_SLUG_MAP.get(c);
    if (page && page.slug !== slug) return page;
  }
  return undefined;
}

/**
 * Related tool pages for `page`, most relevant first: reverse operation,
 * curated relatedToolIds, then siblings in the primary category nearest to
 * the page's own position.
 */
export function relatedToolPages(page: ToolSeoData, limit = 8): ToolSeoData[] {
  const seen = new Set<string>([page.slug]);
  const out: ToolSeoData[] = [];
  const add = (p: ToolSeoData | undefined) => {
    if (!p || seen.has(p.slug) || out.length >= limit) return;
    seen.add(p.slug);
    out.push(p);
  };

  add(complementOf(page.slug));
  for (const id of page.relatedToolIds) add(TOOL_SEO_MAP.get(id));

  const category = primaryCategoryForTool(page.slug);
  if (category) {
    const idx = category.toolSlugs.indexOf(page.slug);
    const ordered = [...category.toolSlugs]
      .map((slug, i) => ({ slug, d: Math.abs(i - idx) }))
      .sort((a, b) => a.d - b.d)
      .map((x) => x.slug);
    for (const slug of ordered) add(TOOL_SLUG_MAP.get(slug));
  }
  return out;
}

/** Tool pages that link to `slug` via relatedToolPages — used by the orphan check. */
export function inboundRelatedCount(slug: string): number {
  return TOOL_SEO_DATA.filter((p) => relatedToolPages(p).some((r) => r.slug === slug)).length;
}
