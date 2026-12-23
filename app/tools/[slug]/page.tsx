import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TOOL_SEO_DATA, TOOL_SLUG_MAP, type ToolExample, type ToolSeoData } from '@/lib/tools/seo-data';
import { ENGINEERING_RECIPES } from '@/lib/recipes';
import { ArticleToolPanel } from '@/components/tools/ArticleToolPanel';
import { JsonishArticlePanel } from '@/components/tools/JsonishPanels';
import { Breadcrumbs } from '@/components/seo/Breadcrumbs';
import { JsonLd } from '@/components/seo/JsonLd';
import { convert, jsonToCode } from '@/lib/jsonish';
import '@/lib/tools';
import { executeTool } from '@/lib/tools/registry';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { SITE_NAME, SITE_URL, absoluteUrl, shortToolName } from '@/lib/seo/site';
import { categoriesForTool, categoryPath, primaryCategoryForTool } from '@/lib/seo/categories';
import { complementOf, relatedToolPages } from '@/lib/seo/related';
import { glossaryForTool } from '@/lib/seo/glossary';
import { glossaryPath, toolPath } from '@/lib/seo/routes';
import { TOOL_PAGE_COUNT } from '@/lib/seo/stats';

// Only slugs from generateStaticParams exist; anything else is a real 404.
export const dynamicParams = false;

/** Tools whose article pages use the richer JSON-ish panel. */
function isJsonishTool(id: string): id is 'fix-json' | 'json-to-code' {
  return id === 'fix-json' || id === 'json-to-code';
}

/** The page's one-click examples; a lone exampleInput counts as one. */
function pageExamples(tool: ToolSeoData): ToolExample[] {
  if (tool.examples?.length) return tool.examples;
  return tool.exampleInput ? [{ label: 'Example', input: tool.exampleInput }] : [];
}

/** Runs the real converter at build time so the example output cannot drift from the tool. */
async function exampleOutput(tool: ToolSeoData, example: ToolExample | undefined): Promise<string | null> {
  if (!example) return null;
  if (tool.id === 'fix-json') {
    const r = convert(example.input, { dialect: tool.preset?.dialect });
    return r.ok ? r.output : null;
  }
  if (tool.id === 'json-to-code') {
    const r = jsonToCode(example.input, {
      target: tool.preset?.target ?? 'python',
      stringLanguage: tool.preset?.stringLanguage,
    });
    return r.ok ? r.output : null;
  }
  // Other tools: run the registered tool; an error (e.g. a codec the build's
  // runtime lacks) just leaves the Example section out.
  const r = await executeTool(example.toolId ?? tool.id, example.input, example.options);
  return r.error || !r.output || r.outputEncoding ? null : r.output;
}

export function generateStaticParams() {
  return TOOL_SEO_DATA.map((tool) => ({ slug: tool.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const tool = TOOL_SLUG_MAP.get(slug);
  if (!tool) return {};
  return buildPageMetadata({
    title: tool.heading,
    description: tool.metaDescription,
    path: toolPath(tool.slug),
    keywords: [...tool.keywords, 'free online tool', 'developer tool no sign-up'],
  });
}

function sectionId(heading: string) {
  return `bs-${heading.replace(/\s+/g, '-').toLowerCase()}`;
}

function buildJsonLd(tool: ToolSeoData) {
  const url = absoluteUrl(toolPath(tool.slug));
  const category = primaryCategoryForTool(tool.slug);
  const webApp = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: shortToolName(tool.heading),
    url,
    description: tool.metaDescription,
    applicationCategory: 'DeveloperApplication',
    ...(category ? { applicationSubCategory: category.name } : {}),
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript. Runs locally in the browser.',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    ...(tool.updatedAt ? { dateModified: tool.updatedAt } : {}),
    publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
  };
  const faqPage = tool.faqs.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: tool.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.q,
          acceptedAnswer: { '@type': 'Answer', text: faq.a },
        })),
      }
    : null;
  return faqPage ? [webApp, faqPage] : [webApp];
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = TOOL_SLUG_MAP.get(slug);
  if (!tool) notFound();

  const name = shortToolName(tool.heading);
  const examples = pageExamples(tool);
  const example = examples[0];
  const output = await exampleOutput(tool, example);
  const primary = primaryCategoryForTool(tool.slug);
  const categories = categoriesForTool(tool.slug);
  const complement = complementOf(tool.slug);
  const related = relatedToolPages(tool).filter((t) => t.slug !== complement?.slug);
  const glossary = glossaryForTool(tool.slug);
  const href = toolPath(tool.slug);
  const relatedRecipes = ENGINEERING_RECIPES.filter((recipe) => recipe.relatedLinks.some((link) => link.href === href));
  const hasFormats = Boolean(tool.supportedFormats?.length || tool.limitations?.length);
  const hasTroubleshooting = Boolean(tool.troubleshooting?.length);

  const crumbs = [
    { name: 'Tools', path: '/tools' },
    ...(primary ? [{ name: primary.name, path: categoryPath(primary.slug) }] : []),
    { name, path: href },
  ];

  return (
    <>
      <JsonLd data={buildJsonLd(tool)} />

      <article className="feat-article">
        <Breadcrumbs items={crumbs} />

        <div className="feat-hero">
          <h1 className="feat-h1">{tool.heading}</h1>
          <p className="feat-lead">{tool.intro}</p>
          {complement && (
            <p className="tool-complement">
              Need the reverse?{' '}
              <Link href={toolPath(complement.slug)} data-related-tool={complement.slug} data-related-source={tool.slug}>
                {shortToolName(complement.heading)}
              </Link>
            </p>
          )}
        </div>

        {isJsonishTool(tool.id) ? (
          <JsonishArticlePanel
            toolId={tool.id}
            preset={tool.preset}
            initialInput={example?.input}
            examples={examples.length > 1 ? examples : []}
          />
        ) : (
          <ArticleToolPanel
            toolId={tool.id}
            title={name}
            initialInput={example?.input}
            examples={examples}
            troubleshootingAnchor={hasTroubleshooting ? 'troubleshooting-heading' : undefined}
          />
        )}

        <div className="feat-prose">
          {example && output && (
            <section className="feat-section" aria-labelledby="example-heading">
              <h2 id="example-heading" className="feat-h2">Example</h2>
              {example.options && Object.keys(example.options).length > 0 && (
                <p>
                  Options:{' '}
                  {Object.entries(example.options).map(([k, v], i) => (
                    <span key={k}>{i > 0 && ', '}{k} <code>{v}</code></span>
                  ))}
                </p>
              )}
              <p>Input:</p>
              <pre className="feat-code-block"><code>{example.input}</code></pre>
              <p>Output:</p>
              <pre className="feat-code-block"><code>{output}</code></pre>
            </section>
          )}

          {hasFormats && (
            <section className="feat-section" aria-labelledby="formats-heading">
              <h2 id="formats-heading" className="feat-h2">Supported Input and Limitations</h2>
              {tool.supportedFormats && tool.supportedFormats.length > 0 && (
                <ul style={{ listStyleType: 'disc' }}>
                  {tool.supportedFormats.map((f) => <li key={f}>{f}</li>)}
                </ul>
              )}
              {tool.limitations && tool.limitations.length > 0 && (
                <>
                  <h3 className="feat-h3">Limitations</h3>
                  <ul style={{ listStyleType: 'disc' }}>
                    {tool.limitations.map((l) => <li key={l}>{l}</li>)}
                  </ul>
                </>
              )}
            </section>
          )}

          {tool.bodySections?.map((section) => (
            <section key={section.heading} className="feat-section" aria-labelledby={sectionId(section.heading)}>
              <h2 id={sectionId(section.heading)} className="feat-h2">{section.heading}</h2>
              {section.paragraphs.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </section>
          ))}

          {hasTroubleshooting && (
            <section className="feat-section" aria-labelledby="troubleshooting-heading">
              <h2 id="troubleshooting-heading" className="feat-h2">Troubleshooting</h2>
              <dl className="tool-troubleshooting">
                {tool.troubleshooting!.map((t) => (
                  <div key={t.problem}>
                    <dt>{t.problem}</dt>
                    <dd>{t.fix}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {tool.useCases.length > 0 && (
            <section className="feat-section" aria-labelledby="use-cases-heading">
              <h2 id="use-cases-heading" className="feat-h2">Common Use Cases</h2>
              <ul style={{ listStyleType: 'disc' }}>
                {tool.useCases.map((uc) => (
                  <li key={uc}>{uc}</li>
                ))}
              </ul>
            </section>
          )}

          {tool.faqs.length > 0 && (
            <section className="feat-section" aria-labelledby="faq-heading">
              <h2 id="faq-heading" className="feat-h2">Frequently Asked Questions</h2>
              {tool.faqs.map((faq) => (
                <div key={faq.q}>
                  <h3 className="feat-h3">{faq.q}</h3>
                  <p>{faq.a}</p>
                </div>
              ))}
            </section>
          )}

          <section className="feat-section" aria-labelledby="privacy-heading">
            <h2 id="privacy-heading" className="feat-h2">Privacy</h2>
            <p>
              {name} runs in your browser. What you paste and what it produces stay on your device and are
              not uploaded or logged. Anonymous usage statistics record only which tool ran and whether it
              succeeded. See <Link href="/features/privacy">Privacy &amp; Security</Link> for details.
            </p>
          </section>

          {related.length > 0 && (
            <section className="feat-section" aria-labelledby="related-heading">
              <h2 id="related-heading" className="feat-h2">Related Tools</h2>
              <ul className="feat-tool-list">
                {related.map((rt) => (
                  <li key={rt.slug} className="feat-tool-row">
                    <Link
                      href={toolPath(rt.slug)}
                      className="feat-tool-name"
                      data-related-tool={rt.slug}
                      data-related-source={tool.slug}
                    >
                      {shortToolName(rt.heading)}
                    </Link>
                    <span className="feat-tool-desc">{rt.metaDescription}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(glossary.length > 0 || relatedRecipes.length > 0) && (
            <section className="feat-section" aria-labelledby="learn-heading">
              <h2 id="learn-heading" className="feat-h2">Learn More</h2>
              <ul className="feat-tool-list">
                {glossary.map((g) => (
                  <li key={g.slug} className="feat-tool-row">
                    <Link href={glossaryPath(g.slug)} className="feat-tool-name">{g.title}</Link>
                    <span className="feat-tool-desc">{g.desc}</span>
                  </li>
                ))}
                {relatedRecipes.map((recipe) => (
                  <li key={recipe.slug} className="feat-tool-row">
                    <Link href={`/recipes/${recipe.slug}`} className="feat-tool-name">{recipe.shortTitle}</Link>
                    <span className="feat-tool-desc">{recipe.summary}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {categories.length > 0 && (
            <p className="tool-categories">
              More tools in{' '}
              {categories.map((c, i) => (
                <span key={c.slug}>
                  {i > 0 && (i === categories.length - 1 ? ' and ' : ', ')}
                  <Link href={categoryPath(c.slug)}>{c.name}</Link>
                </span>
              ))}
              , or browse <Link href="/tools">all {TOOL_PAGE_COUNT} tool guides</Link>.
            </p>
          )}
        </div>
      </article>

      <aside className="feat-toc" aria-label="On this page">
        <p className="feat-toc-title">On this page</p>
        <ul className="feat-toc-list">
          {example && output && <li className="feat-toc-item"><a href="#example-heading">Example</a></li>}
          {hasFormats && <li className="feat-toc-item"><a href="#formats-heading">Supported input</a></li>}
          {tool.bodySections?.map((section) => (
            <li key={section.heading} className="feat-toc-item">
              <a href={`#${sectionId(section.heading)}`}>{section.heading}</a>
            </li>
          ))}
          {hasTroubleshooting && <li className="feat-toc-item"><a href="#troubleshooting-heading">Troubleshooting</a></li>}
          {tool.useCases.length > 0 && <li className="feat-toc-item"><a href="#use-cases-heading">Use Cases</a></li>}
          {tool.faqs.length > 0 && <li className="feat-toc-item"><a href="#faq-heading">FAQ</a></li>}
          {related.length > 0 && <li className="feat-toc-item"><a href="#related-heading">Related Tools</a></li>}
        </ul>

        <p className="feat-toc-title" style={{ marginTop: '1.5rem' }}>Quick links</p>
        <ul className="feat-toc-list">
          <li className="feat-toc-item"><Link href="/">Open SmartDevBox</Link></li>
          {primary && <li className="feat-toc-item"><Link href={categoryPath(primary.slug)}>{primary.name}</Link></li>}
          <li className="feat-toc-item"><Link href="/tools">All {TOOL_PAGE_COUNT} tool guides</Link></li>
        </ul>
      </aside>
    </>
  );
}
