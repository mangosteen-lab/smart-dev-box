/**
 * Tool pages featured on the home page.
 *
 * POPULAR_TOOL_SLUGS is curated from search data (Bing clicks are dominated by
 * LZ-String decompression; Search Console impressions cover JSON repair,
 * diagram decoders and regex). Revisit it when analytics change — the
 * tool_run / tool_success events give per-tool usage without any user data.
 */
import { TOOL_SEO_DATA, TOOL_SLUG_MAP, type ToolSeoData } from '../tools/seo-data';

export const POPULAR_TOOL_SLUGS = [
  'lz-string-decompress',
  'json-formatter',
  'jwt-decoder',
  'base64-decoder',
  'fix-json',
  'python-dict-to-json',
  'java-tostring-to-json',
  'gzip-decompress',
  'regex-tester',
  'drawio-decoder',
  'plantuml-decoder',
  'unix-timestamp-converter',
];

export function popularToolPages(): ToolSeoData[] {
  return POPULAR_TOOL_SLUGS.map((s) => TOOL_SLUG_MAP.get(s)).filter(Boolean) as ToolSeoData[];
}

/** Most recently published tool pages (by createdAt; pages without a known date are skipped). */
export function recentlyAddedToolPages(limit = 10): ToolSeoData[] {
  return TOOL_SEO_DATA.map((t, i) => ({ t, i }))
    .filter(({ t }) => Boolean(t.createdAt))
    .sort((a, b) => (b.t.createdAt! < a.t.createdAt! ? -1 : b.t.createdAt! > a.t.createdAt! ? 1 : a.i - b.i))
    .slice(0, limit)
    .map(({ t }) => t);
}
