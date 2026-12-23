import type { MetadataRoute } from 'next';
import { getSitemapEntries } from '@/lib/seo/routes';

// Generated at build time from the same data as the routes themselves
// (see lib/seo/routes.ts). lastmod is the page's last significant content
// change and is omitted when unknown — never the build timestamp.
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return getSitemapEntries();
}
