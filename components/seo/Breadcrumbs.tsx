import Link from 'next/link';
import { SITE_NAME, absoluteUrl } from '@/lib/seo/site';
import { JsonLd } from './JsonLd';

export interface Crumb {
  name: string;
  /** Site path; the last crumb is the current page. */
  path: string;
}

export function breadcrumbJsonLd(crumbs: Crumb[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: absoluteUrl(c.path),
    })),
  };
}

/**
 * Visible breadcrumb trail plus matching BreadcrumbList JSON-LD, so the
 * structured data always describes links that exist in the HTML.
 * The home crumb is added automatically.
 */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const crumbs: Crumb[] = [{ name: SITE_NAME, path: '/' }, ...items];
  return (
    <>
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <nav aria-label="Breadcrumb" className="seo-breadcrumbs">
        <ol>
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={c.path}>
                {last ? <span aria-current="page">{c.name}</span> : <Link href={c.path}>{c.name}</Link>}
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}
