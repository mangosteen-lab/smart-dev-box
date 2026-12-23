import Link from 'next/link';
import { TOOL_CATEGORIES, categoryPath } from '@/lib/seo/categories';

/** Crawlable site-wide links to every tool category and the main indexes. */
export function FooterNav() {
  return (
    <nav aria-label="Tool categories" className="seo-footer-nav">
      <ul>
        {TOOL_CATEGORIES.map((c) => (
          <li key={c.slug}><Link href={categoryPath(c.slug)}>{c.name}</Link></li>
        ))}
        <li><Link href="/tools">All tool guides</Link></li>
        <li><Link href="/recipes">Recipes</Link></li>
        <li><Link href="/features/privacy">Privacy</Link></li>
      </ul>
    </nav>
  );
}
