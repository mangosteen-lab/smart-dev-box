import type { Metadata } from 'next';
import Link from 'next/link';
import { TOOL_SEO_DATA, type ToolSeoData } from '@/lib/tools/seo-data';
import { ENGINEERING_RECIPES } from '@/lib/recipes';
import { TOOL_COUNT, TOOL_PAGE_COUNT } from '@/lib/seo/stats';
import { TOOL_CATEGORIES, categoryPath, primaryCategoryForTool } from '@/lib/seo/categories';
import { GLOSSARY_TERMS } from '@/lib/seo/glossary';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { glossaryPath, toolPath } from '@/lib/seo/routes';
import { shortToolName } from '@/lib/seo/site';

export const metadata: Metadata = buildPageMetadata({
  title: 'Developer Tool Guides by Category',
  description: `Guides for all ${TOOL_PAGE_COUNT} SmartDevBox tool pages, grouped by category: encoding, compression, JSON, formatters, converters, regex, network, diagrams, tokens and generators.`,
  path: '/tools',
  type: 'website',
});

/* Each tool is listed once, under its primary category. */
type Group = { slug: string; label: string; tools: ToolSeoData[] };
const groups: Group[] = TOOL_CATEGORIES.map((c) => ({ slug: c.slug, label: c.name, tools: [] }));
for (const tool of TOOL_SEO_DATA) {
  const primary = primaryCategoryForTool(tool.slug);
  groups.find((g) => g.slug === primary?.slug)?.tools.push(tool);
}
const nonEmpty = groups.filter((g) => g.tools.length > 0);

export default function ToolsIndexPage() {
  return (
    <>
      <article className="feat-article">
        <div className="feat-hero">
          <h1 className="feat-h1">Developer Tool Guides</h1>
          <p className="feat-lead">
            {TOOL_PAGE_COUNT} tool pages for the {TOOL_COUNT} tools in SmartDevBox — each with a working tool,
            a worked example where one applies, and notes on input formats and common errors.
            Everything runs in your browser; nothing you paste is sent to a server.
          </p>
          <ul className="tool-chip-list">
            {TOOL_CATEGORIES.map((c) => (
              <li key={c.slug}><Link href={categoryPath(c.slug)}>{c.name}</Link></li>
            ))}
          </ul>
        </div>

        <div className="feat-prose">
          {nonEmpty.map(({ slug, label, tools }) => (
            <section key={slug} className="feat-section" aria-labelledby={`cat-${slug}`}>
              <h2 id={`cat-${slug}`} className="feat-h2">
                <Link href={categoryPath(slug)}>{label}</Link>
              </h2>
              <ul className="feat-tool-list">
                {tools.map((tool) => (
                  <li key={tool.slug} className="feat-tool-row">
                    <Link href={toolPath(tool.slug)} className="feat-tool-name">
                      {shortToolName(tool.heading)}
                    </Link>
                    <span className="feat-tool-desc">{tool.metaDescription}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <section className="feat-section" id="more">
            <h2 className="feat-h2">More from SmartDevBox</h2>

            <h3 className="feat-h3">SmartDevBox vs Alternatives</h3>
            <ul className="feat-tool-list">
              <li className="feat-tool-row">
                <Link href="/vs/cyberchef" className="feat-tool-name">SmartDevBox vs CyberChef</Link>
                <span className="feat-tool-desc">How auto-detection compares to CyberChef&apos;s recipe model.</span>
              </li>
              <li className="feat-tool-row">
                <Link href="/vs/jwt-io" className="feat-tool-name">SmartDevBox vs jwt.io</Link>
                <span className="feat-tool-desc">A single-purpose JWT decoder vs an all-in-one toolkit.</span>
              </li>
              <li className="feat-tool-row">
                <Link href="/alternatives/base64decode-org" className="feat-tool-name">SmartDevBox vs base64decode.org</Link>
                <span className="feat-tool-desc">Why a dedicated Base64 site is no longer necessary.</span>
              </li>
              <li className="feat-tool-row">
                <Link href="/vs/jsonlint" className="feat-tool-name">SmartDevBox vs JSONLint</Link>
                <span className="feat-tool-desc">Compare a broad developer toolbox with a JSON-focused suite.</span>
              </li>
              <li className="feat-tool-row">
                <Link href="/vs/transform-tools" className="feat-tool-name">SmartDevBox vs Transform.tools</Link>
                <span className="feat-tool-desc">Everyday developer utilities compared with code and schema transforms.</span>
              </li>
              <li className="feat-tool-row">
                <Link href="/alternatives/cyberchef" className="feat-tool-name">CyberChef Alternative</Link>
                <span className="feat-tool-desc">A simpler option for common single-step developer tasks.</span>
              </li>
            </ul>

            <h3 className="feat-h3">Engineering Recipes</h3>
            <ul className="feat-tool-list">
              <li className="feat-tool-row">
                <Link href="/recipes" className="feat-tool-name">All Engineering Recipes</Link>
                <span className="feat-tool-desc">Workflow-first guides for API debugging, logs, DevOps, security, and AI prompts.</span>
              </li>
              {ENGINEERING_RECIPES.map((recipe) => (
                <li key={recipe.slug} className="feat-tool-row">
                  <Link href={`/recipes/${recipe.slug}`} className="feat-tool-name">{recipe.shortTitle}</Link>
                  <span className="feat-tool-desc">{recipe.summary}</span>
                </li>
              ))}
            </ul>

            <h3 className="feat-h3">Developer Glossary</h3>
            <ul className="feat-tool-list">
              {GLOSSARY_TERMS.map((g) => (
                <li key={g.slug} className="feat-tool-row">
                  <Link href={glossaryPath(g.slug)} className="feat-tool-name">{g.title}</Link>
                  <span className="feat-tool-desc">{g.desc}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </article>

      <aside className="feat-toc" aria-label="On this page">
        <p className="feat-toc-title">Categories</p>
        <ul className="feat-toc-list">
          {nonEmpty.map(({ slug, label }) => (
            <li key={slug} className="feat-toc-item">
              <a href={`#cat-${slug}`}>{label}</a>
            </li>
          ))}
        </ul>
        <p className="feat-toc-title" style={{ marginTop: '1.5rem' }}>Quick links</p>
        <ul className="feat-toc-list">
          <li className="feat-toc-item"><Link href="/">Open SmartDevBox</Link></li>
          <li className="feat-toc-item"><Link href="/features/tools">All {TOOL_COUNT} Tools</Link></li>
          <li className="feat-toc-item"><a href="#more">vs &amp; Glossary</a></li>
        </ul>
        <p className="feat-toc-title" style={{ marginTop: '1.5rem' }}>vs Alternatives</p>
        <ul className="feat-toc-list">
          <li className="feat-toc-item"><Link href="/vs/cyberchef">vs CyberChef</Link></li>
          <li className="feat-toc-item"><Link href="/vs/jwt-io">vs jwt.io</Link></li>
          <li className="feat-toc-item"><Link href="/vs/jsonlint">vs JSONLint</Link></li>
          <li className="feat-toc-item"><Link href="/vs/transform-tools">vs Transform.tools</Link></li>
          <li className="feat-toc-item"><Link href="/alternatives/cyberchef">CyberChef alternative</Link></li>
          <li className="feat-toc-item"><Link href="/alternatives/base64decode-org">vs base64decode.org</Link></li>
        </ul>
      </aside>
    </>
  );
}
