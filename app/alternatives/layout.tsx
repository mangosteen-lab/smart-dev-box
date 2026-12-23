import type { Metadata } from 'next';
import Link from 'next/link';
import { TOOL_COUNT } from '@/lib/seo/stats';
import { FooterNav } from '@/components/seo/FooterNav';

export const metadata: Metadata = {
  metadataBase: new URL('https://smartdevbox.com'),
};

const softwareAppJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'SmartDevBox',
  url: 'https://smartdevbox.com',
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Any (browser-based)',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
  description:
    `SmartDevBox is a free browser-based developer toolbox with ${TOOL_COUNT} built-in tools. It automatically detects input formats and applies the correct tool instantly. No sign-up. 100% client-side.`,
};

export default function AlternativesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="feat-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareAppJsonLd) }}
      />

      {/* ── Sticky sub-nav ─────────────────────────────────────────────────── */}
      <nav aria-label="Alternatives pages navigation" className="feat-subnav">
        <Link href="/" className="feat-subnav-back" aria-label="Back to app">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
          App
        </Link>
        <div className="feat-subnav-links" role="list">
          <Link href="/alternatives/base64decode-org"  className="feat-subnav-link" role="listitem">vs base64decode.org</Link>
          <Link href="/alternatives/cyberchef"         className="feat-subnav-link" role="listitem">CyberChef alternative</Link>
          <Link href="/vs/cyberchef"                   className="feat-subnav-link" role="listitem">vs CyberChef</Link>
          <Link href="/vs/jsonlint"                    className="feat-subnav-link" role="listitem">vs JSONLint</Link>
          <Link href="/vs/jwt-io"                      className="feat-subnav-link" role="listitem">vs jwt.io</Link>
          <Link href="/features/tools"                 className="feat-subnav-link" role="listitem">All Tools</Link>
        </div>
      </nav>

      {/* ── Header CTA ─────────────────────────────────────────────────────── */}
      <div className="feat-hero">
        <Link href="/" className="feat-hero-cta">
          Try SmartDevBox free — no sign-up
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="5" y1="12" x2="19" y2="12"/>
            <polyline points="12 5 19 12 12 19"/>
          </svg>
        </Link>
        <span className="feat-hero-sub">{TOOL_COUNT} tools · 100% client-side · no account required</span>
      </div>

      {/* ── Two-column body (article + TOC slot) ───────────────────────────── */}
      <div className="feat-body">
        {children}
      </div>

      {/* ── Footer CTA ─────────────────────────────────────────────────────── */}
      <footer className="feat-footer">
        <Link href="/" className="feat-footer-cta">
          Try SmartDevBox free — no sign-up
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="5" y1="12" x2="19" y2="12"/>
            <polyline points="12 5 19 12 12 19"/>
          </svg>
        </Link>
        <p className="feat-footer-sub">{TOOL_COUNT} tools · 100% client-side · no account required</p>
        <FooterNav />
      </footer>
    </div>
  );
}
