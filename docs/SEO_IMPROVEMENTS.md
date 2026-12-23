# SEO, indexing and discoverability improvements

Date: 2026-12-23. Status: implemented and tested locally; **not yet deployed**.

## Starting point

- Search Console: 177 URLs in the sitemap, 109 indexed, 68 not indexed (67 of them tool pages). 44 impressions and 1 click in 28 days.
- GA: 375 users, 13.5% engagement rate.
- Bing: about 95% of clicks went to `/tools/lz-string-decompress`.

## Root causes

| # | Problem | Effect |
| --- | --- | --- |
| 1 | `app/sitemap.ts` stamped 161 of 177 URLs with a hardcoded `lastmod` of 2025-05-01, earlier than the pages existed. | Google treats `lastmod` as untrustworthy once it is obviously generated, so it stops using it to schedule recrawls. New tool pages carried the same date as old ones and gave no "new content" signal. |
| 2 | Pages that set `openGraph` replaced the root object, because Next merges metadata shallowly. 172 of 177 pages had no `og:image`, and 4 pages (`/tools`, `/vs/jsonlint`, `/vs/transform-tools`, `/alternatives/cyberchef`) declared the home page as their `og:url`. | Poor link previews. Conflicting URL signals on 4 pages. |
| 3 | Titles in data already contained "\| SmartDevBox" and the root template appended it again, in 22 titles (e.g. "…Entra ID \| SmartDevBox \| SmartDevBox"). | Looks auto-generated and wastes title width. |
| 4 | The home page's H1 and roughly 5,000 words of tool descriptions sat in an `sr-only` block, visible only to crawlers. | Hidden text is a known spam signal, and the visible page had no H1. |
| 5 | Weak internal linking: tool pages linked to about 12 pages and had no category pages. Some pages had only 1–3 inbound links (e.g. `/glossary/what-is-lz-string`, `/tools/python-dict-to-json`). There was a broken link (`/tools/cert-decoder`). | Crawlers find and value pages through internal links; orphaned and near-orphaned tool pages were the ones left unindexed. |
| 6 | Unknown slugs under `/tools/*` and `/recipes/*` rendered on demand instead of returning 404. | Soft-404 risk, and a crawl budget spent on non-pages. |
| 7 | Hardcoded tool counts ("83", "97+", "160+") that disagreed with each other and with the real 150. | Inconsistent, partly false claims. |
| 8 | Tool pages were mostly generic: one example, no troubleshooting, a generic fallback FAQ in JSON-LD. | Thin content compared with competing tools. |
| 9 | No product analytics, and the privacy copy said "no usage tracking" while GA was loaded. | No way to measure what works, and an inaccurate claim. |

## What changed

### Sitemap and routes (P0)

- `lib/seo/routes.ts` is the single route registry: static routes, category pages, glossary pages, tool pages (from `TOOL_SEO_DATA`) and recipes. `app/sitemap.ts` just returns `getSitemapEntries()`, so a new tool page appears in the sitemap automatically.
- `lastmod` comes from real dates only. Each page has `createdAt`/`updatedAt` in its data; for static pages it comes from git history after the 2026-07-09 history import, or from the dates curated in the old sitemap. When no real date is known, `lastmod` is omitted rather than invented. The build time is never used. 94 of 189 URLs now carry a date, and no single date covers more than 28% of URLs.
- Every URL is HTTPS, has no trailing slash, query or fragment, and matches the page's canonical.
- `dynamicParams = false` on `/tools/[slug]`, `/tools/category/[slug]` and `/recipes/[slug]`, so unknown slugs return a real 404 (verified by e2e test and with `next start`).
- `robots.txt` allows everything except `/api/` and points to the sitemap. Both routes are `force-static`. The sitemap is served with `cache-control: public, max-age=0, must-revalidate`, so stale caching is not a concern.

### Metadata and structured data (P0)

- `buildPageMetadata()` in `lib/seo/metadata.ts` gives every page one brand suffix, a self-canonical, matching `og:url`, the shared OG image, Twitter cards and an explicit `robots` directive. If the suffix would push a title past 70 characters it is dropped, so keywords are not truncated.
- Brand names were removed from title data. A test checks that no page has more than one "SmartDevBox" in its title.
- Breadcrumbs (`components/seo/Breadcrumbs.tsx`) are visible on the page and emitted as `BreadcrumbList` JSON-LD. The glossary pages' breadcrumb JSON-LD no longer points the "Glossary" crumb at the page itself.
- Tool pages emit one `WebApplication` object, plus `FAQPage` only when the page has real FAQs; the generic fallback FAQ was removed. Category pages emit `CollectionPage` with an `ItemList`.

### Internal linking (P0)

- 12 category pages at `/tools/category/<slug>`: compression, diagrams, regex, json, serialization, auth-security, encoding-decoding, formatters, converters, generators, network, inspectors. Each has its own intro text, every tool in the category, and related glossary pages.
- Tool pages show breadcrumbs (Tools › category › tool) and a "Need the reverse?" link to the complementary tool (decode↔encode, compress↔decompress, A-to-B↔B-to-A). Their Related Tools list is ordered complement first, then the curated related tools, then category siblings. They also link glossary terms and recipes, and their categories.
- A site-wide footer links all categories, from every layout.
- The home page has a visible, crawlable directory: popular tools, recently added (by `createdAt`), every tool grouped by category, recipes, the glossary and an FAQ.
- Tests ensure every tool page belongs to a category, every page has inbound links, and every glossary and recipe link resolves.

### Home page (P0)

- Title: "SmartDevBox – Free Online Developer Tools | JSON, JWT, Base64 & More". The description includes the live tool count.
- A visible H1, "Paste Anything. Instantly Decode, Format or Convert.", sits in one compact line with the benefits (150 tools, format auto-detected, runs locally, no sign-up). The input stays first on screen on both desktop and mobile.
- 10 one-click format examples (JSON, LZ-String, Base64, JWT, URL, timestamp, UUID, SQL, XML, gzip). A test checks that each one is detected as the intended tool and runs.
- The tool count is computed from the registry (`lib/seo/stats.ts`) everywhere it appears, including the OG image.
- The hidden `sr-only` block is gone. Home HTML went from 171 KB to 117 KB (41 KB to 22 KB gzipped).

### Priority pages (P1)

Each page got tested one-click examples, supported formats, limitations and troubleshooting, plus a targeted meta description where needed. All examples are executed by `__tests__/seo-content.test.ts`.

| Page | Main changes |
| --- | --- |
| lz-string-decompress | The tool now accepts a whole share link, picking the value out of `#hash` or `?param=`. It repairs `+` that became spaces and percent-encoding, and strips quotes. It prefers results that round-trip exactly, rejects junk output (including C1 control characters), and explains failures. JSON results are highlighted. Three examples: URL-safe, Base64 and a playground link. |
| lz-string-compress | Examples, and an honest note on when compression makes output longer. |
| glossary/what-is-lz-string | Measured size table, which replaces the unsupported "50–90% savings" claim; the real figures run from 63% smaller to 53% longer. The variant table corrected to bits per character. New sections on recognising output (the `N4Ig` prefix) and decompressing in code, including handling `null`. Links to gzip and the compression category. |
| fix-json, python-dict-to-json, java-tostring-to-json, json-to-python-dict | 2–4 examples each: Lombok, Map.toString, IntelliJ, Kotlin, boto3, MongoDB, stringified JSON. Limitations and troubleshooting. The parser now understands `tzinfo=tzutc()` from boto3 output, which previously produced a warning and dropped the timezone. |
| gzip-decompress, drawio-decoder, plantuml-decoder | Examples generated by the site's own encoders (gzip, zlib, hex, `~1` links, multi-cell diagrams), plus formats, limitations and troubleshooting. |
| regex-tester | Now usable from the landing page, with pattern and flags inputs. Three examples: emails, named groups, multiline log. Fixed an infinite loop on patterns that match the empty string (`a*`, `\b`). Numbered capture groups are shown. Output capped at 10,000 matches. |
| regex-generator | Four examples, plus an explanation of how literal one-sample patterns are. |
| recipes/decode-jwt-token-from-azure-ad | Title fixed, plus v1 vs v2 issuer/audience, delegated `scp` vs application `roles`, Microsoft Graph tokens, a new FAQ and a link to the glossary. |

Also fixed while verifying examples: the JWT detector claimed URLs and hostnames (`a.b.c`) with 0.95 confidence. It now requires an `eyJ` header and the base64url alphabet.

### Analytics (P1)

- `lib/analytics.ts` is the only way to send events: `tool_run`, `tool_success`, `tool_error`, `copy_result`, `download_result`, `auto_detect_success`, `auto_detect_failure`, `example_loaded`, `related_tool_click`.
- Parameters are allowlisted: `tool_id`, `tool_category`, `operation`, `error_category`, `surface`, `target_tool`, `example_index`, `candidate_count`. Strings must match `^[a-z0-9][a-z0-9_./-]{0,63}$`. Plugin tool IDs are reported as `custom_plugin`. Error messages are reduced to a fixed category. Identical events within 2 s are dropped.
- No input, output, clipboard content, tokens or error text is ever sent. An e2e test pastes a JWT and checks the data layer never contains it.
- Nothing is sent when the browser sets Global Privacy Control. GA is configured with Google signals and ad personalisation off. The privacy copy was corrected to mention anonymous usage statistics.
- Every place that runs a tool (home input, detection bar, sidebar, command palette, landing-page panels, diff panel, keyboard and AI routing) goes through `runToolTracked()`.

### Audit and CI (P1)

- `npm run seo:audit` (`scripts/seo-audit.mjs`, no dependencies) reads the prerendered build and writes `.next/seo-audit-report.md`.
- **Critical checks (exit 1):**
  - Sitemap: URLs vs built pages, duplicates, URL form, non-200 pages, `lastmod` format, future dates, generated-looking dates.
  - `robots.txt`; 404 status of the not-found page.
  - Per page: missing title, description, canonical, H1 or `og:image`; canonical or `og:url` mismatch; noindex pages in the sitemap; repeated brand; duplicate titles; invalid JSON-LD.
  - Links: broken internal links, orphan pages.
- **Warnings:** long titles, description length, thin pages, multiple or hidden H1, duplicate descriptions, indexable pages missing from the sitemap, sitemap caching.
- `--app-dir <dir>` audits another build. `--base-url https://smartdevbox.com` also checks the live sitemap, `robots.txt`, the 404 status, trailing-slash behaviour, and a sample of URLs for status and canonical.
- CI runs it after Build and uploads the report as an artifact.

## Before and after

Both columns come from `npm run seo:audit`: "before" on a copy of the build taken before any change, "after" on the final build.

| Measure | Before | After |
| --- | --- | --- |
| Audit result | FAIL (202 critical) | PASS (0 critical, 43 warnings) |
| Sitemap URLs | 177 | 189 (+12 category pages) |
| URLs sharing one `lastmod` | 161 (2025-05-01, earlier than the site) | 53 at most (2026-12-18, the real date those pages were added) |
| URLs with a `lastmod` | 177, mostly invented | 94, all real; the rest omit it |
| Pages with `og:image` | 5 | 189 |
| Titles with the brand twice | 22 | 0 |
| Wrong `og:url` | 4 | 0 |
| Broken internal links | 3 | 0 |
| Long titles (>70 chars) | 76 | 16 |
| Internal links in the build | 4,961 | 10,131 |
| Average internal links per page | 28 | 54 |
| Average visible words per tool page | 523 | 691 |
| Minimum inbound links (excl. home) | 1 | 3 |
| Home: visible H1 | no (`sr-only`) | yes |
| Unknown `/tools/x` | rendered on demand | 404 |
| Jest tests | 228 | 391 |
| Playwright tests | 17 | 25 |

Priority pages (visible words / unique internal links in the HTML):

| Page | Before | After |
| --- | --- | --- |
| /tools/lz-string-decompress | 574 / 12 | 1,137 / 30 |
| /tools/lz-string-compress | 618 / 12 | 912 / 30 |
| /glossary/what-is-lz-string | 1,160 / 26 | 1,520 / 39 |
| /tools/fix-json | 642 / 13 | 1,007 / 30 |
| /tools/python-dict-to-json | 588 / 12 | 921 / 29 |
| /tools/java-tostring-to-json | 573 / 12 | 1,011 / 29 |
| /tools/json-to-python-dict | 499 / 12 | 773 / 29 |
| /tools/gzip-decompress | 761 / 15 | 1,107 / 29 |
| /tools/drawio-decoder | 555 / 12 | 864 / 29 |
| /tools/plantuml-decoder | 603 / 13 | 860 / 28 |
| /tools/regex-tester | 763 / 14 | 1,125 / 27 |
| /tools/regex-generator | 712 / 11 | 990 / 24 |
| /recipes/decode-jwt-token-from-azure-ad | 599 / 17 | 922 / 30 |

## Files

**New:**
- `lib/seo/`: `site`, `metadata`, `routes`, `categories`, `glossary`, `related`, `featured`, `stats`
- `lib/analytics.ts`, `lib/tools/run-tracked.ts`, `lib/home-examples.ts`
- `components/seo/`: `Breadcrumbs`, `JsonLd`, `FooterNav`, `RelatedLinkTracker`
- `app/tools/category/[slug]/page.tsx`
- `scripts/seo-audit.mjs`
- `__tests__/seo.test.ts`, `__tests__/seo-content.test.ts`, `e2e/seo.spec.ts`
- this document

**Changed:**
- **Routing and metadata:** `app/sitemap.ts`, `app/robots.ts`, `app/layout.tsx`, `app/page.tsx`, `app/opengraph-image.tsx`
- **Tools, recipes, features, vs and alternatives:**
  - `app/tools/[slug]/page.tsx`, `app/tools/page.tsx`
  - `app/recipes/[slug]/page.tsx`, `app/recipes/page.tsx`
  - every layout under `app/*/layout.tsx`
  - the `app/features/*`, `app/vs/*` and `app/alternatives/*` pages
- **Glossary:** all 16 `app/glossary/*/page.tsx` files (breadcrumb JSON-LD); `what-is-lz-string` (content) and `what-is-an-x509-certificate` (broken link)
- **Components:** `components/tools/` `ArticleToolPanel`, `JsonishPanels`, `UniversalInput`, `DetectionBar`, `ToolSidebar`, `OutputPanel`, `SplitDiffPanel`; `components/CommandPalette.tsx`, `components/layout/Navbar.tsx`, `components/features/RelatedArticles.tsx`
- **Data and logic:**
  - `lib/tools/seo-data.ts`, `seo-data-jsonish.ts`, `seo-data-codecs.ts`
  - `lib/recipes.ts`, `lib/home-schema.ts`
  - `lib/tools/encoding/index.ts` (LZ-String, JWT detector), `lib/tools/inspection/index.ts` (regex tester), `lib/jsonish/parse-literal.ts` (`tzutc`), `lib/tools/plugin-registry.ts`
- **Other:** `app/globals.css`, `package.json` (`seo:audit` script), `.github/workflows/ci.yml`, `AGENTS.md`

No dependencies were added.

## Deployment requirements

1. Merge and deploy as usual (`npm run deploy`). No new environment variables or services.
2. After deploying, run `npm run seo:audit -- --base-url https://smartdevbox.com` and confirm the live checks pass. In particular, unknown URLs must return 404 through Cloudflare/OpenNext as well.
3. In Google Search Console and Bing Webmaster Tools, resubmit `https://smartdevbox.com/sitemap.xml`. Use URL Inspection → Request indexing for the home page, the 12 category pages and the priority pages above (Google limits this to a few per day).
4. Check that GA still receives events; the new custom events appear under Events after about 24 hours. To report on them by tool, register `tool_id`, `tool_category`, `surface` and `error_category` as event-scoped custom dimensions in GA4.

## Manual verification

1. `npm run check && npm run build && npm run seo:audit`: all pass.
2. `npx next start -p 3100`, then:
   - `curl -s localhost:3100/sitemap.xml | grep -c '<url>'` → 189; no `lastmod` before 2026-05 or after today.
   - `curl -o /dev/null -w '%{http_code}' localhost:3100/tools/nope` → 404.
   - View source of `/`, `/tools/lz-string-decompress`, `/tools/category/compression` and `/recipes/decode-jwt-token-from-azure-ad`. Each should have one title with a single "SmartDevBox", a canonical equal to the URL, `og:image`, a visible H1 and breadcrumb JSON-LD. The page text should be present in the HTML.
3. In the browser, on the home page:
   - Click each format example; the matching tool is offered.
   - On a phone-sized window, the input is above the fold.
4. On `/tools/lz-string-decompress`:
   - Click "Whole share link"; the TypeScript code appears.
   - Paste a value with a `+` replaced by a space; it still decodes.
5. On `/tools/regex-tester`, load "Named groups", then change the pattern and press the tool button.
6. With GA debug (Tag Assistant), run a tool and copy the result. Only `tool_run`, `tool_success` and `copy_result` are sent, with tool IDs and no input text.

## Known follow-ups (not done here)

- The 43 audit warnings:
  - 14 glossary pages and 2 other pages have titles of 71–82 characters.
  - 19 feature and glossary descriptions exceed 170 characters.
  - 6 codec tool descriptions are shorter than 70 characters.
- 24 registered text tools have no landing page. They are reachable in the app but not indexable.
- On narrow phones the navbar's "100% client-side" pill is clipped at the right edge. This was already the case before these changes.
- Fixed after the first CI run: text typed or pasted before React hydrated was ignored by the home input and the tool-page panels (`components/tools/usePrehydrationInput.ts`, with e2e regression tests). CI now runs Playwright against the production build (`E2E_SERVER=start`), which removes dev-server compile races. Local `npm run test:e2e` still uses the dev server.
