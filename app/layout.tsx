import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import Script from 'next/script';
import './globals.css';
import { ThemeProvider } from '@/components/layout/ThemeProvider';
import { Navbar } from '@/components/layout/Navbar';
import { OG_IMAGES, SITE_URL } from '@/lib/seo/site';
import { TOOL_COUNT } from '@/lib/seo/stats';

const geistMono = localFont({
  src: './fonts/GeistMonoVF.woff',
  weight: '100 900',
  variable: '--font-mono',
  display: 'swap',
  preload: true,
});

const BASE_URL = SITE_URL;
const DEFAULT_TITLE = 'SmartDevBox – Free Online Developer Tools | JSON, JWT, Base64 & More';
const DEFAULT_DESCRIPTION =
  `Paste anything: SmartDevBox detects the format and decodes, formats or converts it in your browser. ${TOOL_COUNT} free tools for JSON, JWT, Base64, LZ-String and more. No sign-up.`;

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)',  color: '#0f1117' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
  colorScheme: 'dark light',
};

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: '%s | SmartDevBox',
  },
  description: DEFAULT_DESCRIPTION,
  keywords: [
    'developer tools',
    'dev toolbox',
    'online developer tools',
    'base64 decoder',
    'base64 encode decode online',
    'json formatter',
    'json pretty print',
    'json validator',
    'jwt decoder',
    'jwt inspector',
    'jwt token decoder online',
    'xml formatter',
    'sql formatter',
    'url encoder decoder',
    'url parser',
    'hash generator',
    'sha256 hash online',
    'md5 hash generator',
    'uuid generator',
    'ulid generator',
    'unix timestamp converter',
    'epoch time converter',
    'color converter hex rgb hsl',
    'number base converter binary hex',
    'json to csv',
    'json to yaml',
    'csv to json',
    'cron expression parser',
    'x509 certificate decoder',
    'pem certificate viewer',
    'regex tester',
    'jsonpath evaluator',
    'random password generator',
    'qr code generator',
    'SmartDevBox',
  ],
  authors: [{ name: 'SmartDevBox' }],
  creator: 'SmartDevBox',
  alternates: {
    canonical: BASE_URL,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1,
    },
  },
  openGraph: {
    type: 'website',
    url: BASE_URL,
    siteName: 'SmartDevBox',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: OG_IMAGES,
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: OG_IMAGES.map((i) => i.url),
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning className={geistMono.variable}>
      <head>
        {/* Preconnect to Google Analytics to reduce DNS/TLS latency */}
        <link rel="preconnect" href="https://www.googletagmanager.com" />
        <link rel="dns-prefetch" href="https://www.googletagmanager.com" />
      </head>
      {/* Google Analytics — loaded after page is interactive */}
      <Script src="https://www.googletagmanager.com/gtag/js?id=G-6Q9YWVQLYN" strategy="lazyOnload" />
      <Script id="gtag-init" strategy="lazyOnload">{`
        window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        gtag('js', new Date());
        gtag('config', 'G-6Q9YWVQLYN', { allow_google_signals: false, allow_ad_personalization_signals: false });
      `}</Script>
      <body className="flex flex-col" style={{ minHeight: '100vh' }}>
        {/* Set data-theme before first paint to avoid flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=JSON.parse(localStorage.getItem('devbox-storage')||'{}');var dark=s.state&&s.state.isDark!==undefined?s.state.isDark:true;document.documentElement.setAttribute('data-theme',dark?'dark':'light');}catch(e){}})();`,
          }}
        />
        <ThemeProvider>
          <Navbar toolCount={TOOL_COUNT} />
          <main className="flex-1 flex overflow-hidden">{children}</main>
        </ThemeProvider>
      </body>
    </html>
  );
}
