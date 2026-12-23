import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TOOL_SLUG_MAP, type ToolSeoData } from '@/lib/tools/seo-data';
import { ENGINEERING_RECIPES } from '@/lib/recipes';
import { Breadcrumbs } from '@/components/seo/Breadcrumbs';
import { JsonLd } from '@/components/seo/JsonLd';
import { CATEGORY_SLUG_MAP, TOOL_CATEGORIES, categoryPath } from '@/lib/seo/categories';
import { GLOSSARY_TERMS } from '@/lib/seo/glossary';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { glossaryPath, toolPath } from '@/lib/seo/routes';
import { absoluteUrl, shortToolName } from '@/lib/seo/site';

export const dynamicParams = false;

export function generateStaticParams() {
  return TOOL_CATEGORIES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const category = CATEGORY_SLUG_MAP.get(slug);
  if (!category) return {};
  return buildPageMetadata({
    title: category.title,
    description: category.metaDescription,
    path: categoryPath(category.slug),
    type: 'website',
  });
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = CATEGORY_SLUG_MAP.get(slug);
  if (!category) notFound();

  const tools = category.toolSlugs.map((s) => TOOL_SLUG_MAP.get(s)).filter(Boolean) as ToolSeoData[];
  const toolHrefs = new Set(tools.map((t) => toolPath(t.slug)));
  const glossary = GLOSSARY_TERMS.filter((g) => category.glossarySlugs.includes(g.slug));
  const recipes = ENGINEERING_RECIPES.filter((r) => r.relatedLinks.some((l) => toolHrefs.has(l.href)));
  const others = TOOL_CATEGORIES.filter((c) => c.slug !== category.slug);

  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: category.title,
    description: category.metaDescription,
    url: absoluteUrl(categoryPath(category.slug)),
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: tools.length,
      itemListElement: tools.map((t, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: shortToolName(t.heading),
        url: absoluteUrl(toolPath(t.slug)),
      })),
    },
  };

  return (
    <>
      <JsonLd data={itemList} />
      <article className="feat-article">
        <Breadcrumbs items={[{ name: 'Tools', path: '/tools' }, { name: category.name, path: categoryPath(category.slug) }]} />
        <div className="feat-hero">
          <h1 className="feat-h1">{category.name} Tools</h1>
          {category.intro.map((p, i) => (
            <p key={i} className="feat-lead">{p}</p>
          ))}
        </div>

        <div className="feat-prose">
          <section className="feat-section" aria-labelledby="tools-heading">
            <h2 id="tools-heading" className="feat-h2">{tools.length} {category.name} tools</h2>
            <ul className="feat-tool-list">
              {tools.map((t) => (
                <li key={t.slug} className="feat-tool-row">
                  <Link href={toolPath(t.slug)} className="feat-tool-name" data-related-tool={t.slug}>
                    {shortToolName(t.heading)}
                  </Link>
                  <span className="feat-tool-desc">{t.metaDescription}</span>
                </li>
              ))}
            </ul>
          </section>

          {(glossary.length > 0 || recipes.length > 0) && (
            <section className="feat-section" aria-labelledby="learn-heading">
              <h2 id="learn-heading" className="feat-h2">Learn More</h2>
              <ul className="feat-tool-list">
                {glossary.map((g) => (
                  <li key={g.slug} className="feat-tool-row">
                    <Link href={glossaryPath(g.slug)} className="feat-tool-name">{g.title}</Link>
                    <span className="feat-tool-desc">{g.desc}</span>
                  </li>
                ))}
                {recipes.map((r) => (
                  <li key={r.slug} className="feat-tool-row">
                    <Link href={`/recipes/${r.slug}`} className="feat-tool-name">{r.shortTitle}</Link>
                    <span className="feat-tool-desc">{r.summary}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="feat-section" aria-labelledby="other-heading">
            <h2 id="other-heading" className="feat-h2">Other Categories</h2>
            <ul className="tool-chip-list">
              {others.map((c) => (
                <li key={c.slug}><Link href={categoryPath(c.slug)}>{c.name}</Link></li>
              ))}
            </ul>
          </section>
        </div>
      </article>

      <aside className="feat-toc" aria-label="Categories">
        <p className="feat-toc-title">Categories</p>
        <ul className="feat-toc-list">
          {TOOL_CATEGORIES.map((c) => (
            <li key={c.slug} className="feat-toc-item">
              {c.slug === category.slug ? <span aria-current="page">{c.name}</span> : <Link href={categoryPath(c.slug)}>{c.name}</Link>}
            </li>
          ))}
        </ul>
        <p className="feat-toc-title" style={{ marginTop: '1.5rem' }}>Quick links</p>
        <ul className="feat-toc-list">
          <li className="feat-toc-item"><Link href="/">Open SmartDevBox</Link></li>
          <li className="feat-toc-item"><Link href="/tools">All tool guides</Link></li>
        </ul>
      </aside>
    </>
  );
}
