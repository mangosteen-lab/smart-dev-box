import type { Metadata } from 'next';
import Link from 'next/link';
import DevboxApp from './DevboxApp';
import { TOOL_SEO_DATA, type ToolSeoData } from '@/lib/tools/seo-data';
import { ENGINEERING_RECIPES } from '@/lib/recipes';
import { HOME_FAQS, homePageJsonLd } from '@/lib/home-schema';
import { JsonLd } from '@/components/seo/JsonLd';
import { RelatedLinkTracker } from '@/components/seo/RelatedLinkTracker';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { TOOL_COUNT } from '@/lib/seo/stats';
import { TOOL_CATEGORIES, categoryPath, primaryCategoryForTool } from '@/lib/seo/categories';
import { GLOSSARY_TERMS } from '@/lib/seo/glossary';
import { popularToolPages, recentlyAddedToolPages } from '@/lib/seo/featured';
import { glossaryPath, recipePath, toolPath } from '@/lib/seo/routes';
import { shortToolName } from '@/lib/seo/site';

const HOME_TITLE = 'SmartDevBox – Free Online Developer Tools | JSON, JWT, Base64 & More';
const HOME_DESCRIPTION =
  `Paste anything: SmartDevBox detects the format and decodes, formats or converts it in your browser. ` +
  `${TOOL_COUNT} free tools for JSON, JWT, Base64, LZ-String and more. No sign-up.`;

export const metadata: Metadata = buildPageMetadata({
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  path: '/',
  type: 'website',
  absoluteTitle: true,
});

/** Tool pages grouped under their primary category, for the A–Z directory. */
function toolsByCategory() {
  const groups = TOOL_CATEGORIES.map((c) => ({ category: c, tools: [] as ToolSeoData[] }));
  for (const tool of TOOL_SEO_DATA) {
    const primary = primaryCategoryForTool(tool.slug);
    groups.find((g) => g.category.slug === primary?.slug)?.tools.push(tool);
  }
  return groups.filter((g) => g.tools.length > 0);
}

function ToolLinkList({ tools, testId }: { tools: ToolSeoData[]; testId: string }) {
  return (
    <ul className="home-tool-grid" data-testid={testId}>
      {tools.map((t) => (
        <li key={t.slug}>
          <Link href={toolPath(t.slug)} data-related-tool={t.slug}>
            <span className="home-tool-name">{shortToolName(t.heading)}</span>
            <span className="home-tool-desc">{t.metaDescription.split(/(?<=\.)\s/)[0]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The interactive workspace fills the first screen; the directory below it is
 * ordinary visible HTML, so every category and tool page is linked from the
 * home page without JavaScript.
 */
export default function Home() {
  const popular = popularToolPages();
  const recent = recentlyAddedToolPages(10);
  const directory = toolsByCategory();

  return (
    <div className="home-shell">
      <JsonLd data={homePageJsonLd(TOOL_COUNT)} />
      <RelatedLinkTracker surface="home" />

      <section className="home-app" aria-label="SmartDevBox workspace">
        <header className="home-intro">
          <h1 className="home-h1">Paste Anything. Instantly Decode, Format or Convert.</h1>
          <p className="home-benefits">
            <span data-testid="home-tool-count">{TOOL_COUNT} tools</span>
            <span>Format auto-detected</span>
            <span>Runs locally in your browser</span>
            <span>No sign-up</span>
          </p>
        </header>
        <div className="home-app-body">
          <DevboxApp />
        </div>
        <a href="#browse-tools" className="home-scroll-hint">Browse all tools ↓</a>
      </section>

      <div className="home-directory" id="browse-tools">
        <section aria-labelledby="popular-heading" className="home-section">
          <h2 id="popular-heading">Popular tools</h2>
          <ToolLinkList tools={popular} testId="home-popular" />
        </section>

        {recent.length > 0 && (
          <section aria-labelledby="recent-heading" className="home-section">
            <h2 id="recent-heading">Recently added</h2>
            <ToolLinkList tools={recent} testId="home-recent" />
          </section>
        )}

        <section aria-labelledby="categories-heading" className="home-section">
          <h2 id="categories-heading">Browse by category</h2>
          <div className="home-categories">
            {directory.map(({ category, tools }) => (
              <div key={category.slug} className="home-category">
                <h3>
                  <Link href={categoryPath(category.slug)}>{category.name}</Link>
                  <span className="home-category-count">{category.toolSlugs.length}</span>
                </h3>
                <ul>
                  {tools.map((t) => (
                    <li key={t.slug}>
                      <Link href={toolPath(t.slug)}>{shortToolName(t.heading)}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="how-heading" className="home-section home-prose">
          <h2 id="how-heading">How SmartDevBox works</h2>
          <p>
            Paste a value into the box above. SmartDevBox scores it against every built-in tool and runs the best
            match automatically — a JWT is decoded, minified JSON is formatted, an LZ-String or gzip blob is
            decompressed. Less certain matches appear as suggestions you can pick with one click. Everything runs
            in your browser tab: nothing you paste is uploaded or logged, and there is no account to create.{' '}
            <Link href="/features/auto-detection">How detection works</Link> ·{' '}
            <Link href="/features/privacy">Privacy details</Link>
          </p>
        </section>

        <section aria-labelledby="recipes-heading" className="home-section">
          <h2 id="recipes-heading">Engineering recipes</h2>
          <ul className="home-link-list">
            {ENGINEERING_RECIPES.map((r) => (
              <li key={r.slug}>
                <Link href={recipePath(r.slug)}>{r.title}</Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="glossary-heading" className="home-section">
          <h2 id="glossary-heading">Developer glossary</h2>
          <ul className="home-link-list">
            {GLOSSARY_TERMS.map((g) => (
              <li key={g.slug}>
                <Link href={glossaryPath(g.slug)}>{g.title}</Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq-heading" className="home-section home-prose">
          <h2 id="faq-heading">Frequently asked questions</h2>
          {HOME_FAQS.map((f) => (
            <div key={f.q}>
              <h3>{f.q}</h3>
              <p>{f.a}</p>
            </div>
          ))}
        </section>

        <nav aria-label="More from SmartDevBox" className="home-section home-more">
          <Link href="/tools">All tool guides</Link>
          <Link href="/features/tools">Feature list</Link>
          <Link href="/recipes">Recipes</Link>
          <Link href="/vs/cyberchef">vs CyberChef</Link>
          <Link href="/vs/jwt-io">vs jwt.io</Link>
          <Link href="/vs/jsonlint">vs JSONLint</Link>
          <Link href="/vs/transform-tools">vs Transform.tools</Link>
          <Link href="/alternatives/cyberchef">CyberChef alternative</Link>
          <Link href="/alternatives/base64decode-org">vs base64decode.org</Link>
          <Link href="/features/plugins">Plugins</Link>
        </nav>
      </div>
    </div>
  );
}
