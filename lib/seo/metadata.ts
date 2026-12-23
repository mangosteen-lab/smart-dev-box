import type { Metadata } from 'next';
import { OG_IMAGES, SITE_NAME, TITLE_SUFFIX, absoluteUrl, stripBrand } from './site';

/** Longer titles are cut off in results, so the brand is dropped rather than the keywords. */
export const MAX_TITLE_LENGTH = 70;

export interface PageMetadataInput {
  /** Page title without the brand; the root layout template appends " | SmartDevBox". */
  title: string;
  description: string;
  /** Site path, e.g. "/tools/base64-decoder". Used for the canonical and og:url. */
  path: string;
  keywords?: string[];
  type?: 'website' | 'article';
  /** Excludes the page from search results (and, via the route registry, from the sitemap). */
  noindex?: boolean;
  /** Use the title as-is, without the brand template (e.g. titles that already start with the brand). */
  absoluteTitle?: boolean;
}

/**
 * Builds a complete Metadata object for a page: one brand suffix, a canonical
 * URL, Open Graph and Twitter cards with the shared image, and indexing
 * directives. Next merges metadata shallowly, so pages that set `openGraph`
 * themselves would otherwise lose the root image — use this helper instead.
 */
export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const title = stripBrand(input.title);
  const url = absoluteUrl(input.path);
  return {
    title: input.absoluteTitle || title.length + TITLE_SUFFIX.length > MAX_TITLE_LENGTH ? { absolute: title } : title,
    description: input.description,
    ...(input.keywords?.length ? { keywords: input.keywords } : {}),
    alternates: { canonical: url },
    robots: input.noindex ? { index: false, follow: true } : { index: true, follow: true },
    openGraph: {
      type: input.type ?? 'article',
      siteName: SITE_NAME,
      title,
      description: input.description,
      url,
      images: OG_IMAGES,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: input.description,
      images: OG_IMAGES.map((i) => i.url),
    },
  };
}
