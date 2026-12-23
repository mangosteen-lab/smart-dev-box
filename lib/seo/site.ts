/**
 * Site-wide SEO constants and small helpers shared by metadata, sitemap,
 * structured data and the SEO audit. Keep this file dependency-free so it can
 * be imported from server components, client components and Node scripts.
 */

export const SITE_URL = 'https://smartdevbox.com';
export const SITE_NAME = 'SmartDevBox';

/** The root layout's title template appends this to every page title. */
export const TITLE_SUFFIX = ` | ${SITE_NAME}`;

/** Shared Open Graph image; child segments that set `openGraph` must repeat it. */
export const OG_IMAGES = [
  { url: '/opengraph-image', width: 1200, height: 630, alt: 'SmartDevBox — developer tools that run in your browser' },
];

/**
 * Canonical absolute URL for a site path. The home page is the bare origin
 * (matching the existing canonical and `public/_headers`); every other path has
 * no trailing slash and no query string.
 */
export function absoluteUrl(path: string): string {
  if (!path.startsWith('/')) throw new Error(`absoluteUrl: path must start with "/": ${path}`);
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, '');
  return clean ? `${SITE_URL}${clean}` : SITE_URL;
}

const BRAND_SUFFIX = new RegExp(`\\s*[|—–-]\\s*${SITE_NAME}\\s*$`, 'i');

/**
 * Removes trailing " | SmartDevBox" / " — SmartDevBox" suffixes so the root
 * title template can add exactly one. Page data should not carry the brand.
 */
export function stripBrand(title: string): string {
  let out = title.trim();
  while (BRAND_SUFFIX.test(out)) out = out.replace(BRAND_SUFFIX, '').trim();
  return out;
}

/** "Base64 Decoder — Decode Base64 Online, Free" → "Base64 Decoder". */
export function shortToolName(heading: string): string {
  return heading.split(' — ')[0].trim();
}

/** Valid ISO calendar date in YYYY-MM-DD form (used for createdAt / updatedAt). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}
