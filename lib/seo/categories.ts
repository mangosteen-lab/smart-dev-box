/**
 * Topic categories for tool pages. Each category gets a crawlable page at
 * /tools/category/<slug>, and every tool page links to its categories, so a
 * new tool is reachable as soon as it is listed here. `__tests__/seo.test.ts`
 * fails when a tool page belongs to no category.
 *
 * A tool may appear in several categories (JSON to YAML is both a JSON tool
 * and a converter); its primary category, used for breadcrumbs, is the first
 * match in PRIMARY_ORDER.
 */

export interface ToolCategory {
  slug: string;
  /** Short name for links, breadcrumbs and headings. */
  name: string;
  /** Page <title> (brand is appended by the layout template). */
  title: string;
  metaDescription: string;
  /** Opening paragraphs: what the group covers and how to pick a tool in it. */
  intro: string[];
  /** Tool page slugs, in display order. */
  toolSlugs: string[];
  /** Glossary article slugs that explain formats in this category. */
  glossarySlugs: string[];
}

export const TOOL_CATEGORIES: ToolCategory[] = [
  {
    slug: 'encoding-decoding',
    name: 'Encoding & Decoding',
    title: 'Encoding & Decoding Tools — Base64, URL, HTML, Hex, Base58 and More',
    metaDescription:
      'Encode and decode Base64, Base32, Base58, Base45, Ascii85, URL, HTML entities, hex, quoted-printable and MIME headers. Free, runs locally in your browser.',
    intro: [
      'Encodings turn bytes into text that survives a channel that only accepts certain characters: Base64 for JSON and email bodies, percent-encoding for URLs, HTML entities for markup, quoted-printable and MIME encoded-words for email headers.',
      'Every decoder here has a matching encoder, so you can round-trip a value to check it. If you are not sure which encoding you have, paste it on the home page: SmartDevBox detects Base64, hex, URL-encoded and entity-encoded text automatically.',
    ],
    toolSlugs: [
      'base64-decoder', 'base64-encoder', 'base64-image-decoder', 'base32-decoder', 'base32-encoder',
      'url-decoder', 'url-encoder', 'html-decoder', 'html-encoder', 'hex-to-ascii', 'ascii-to-hex',
      'backslash-unescape', 'backslash-escape', 'json-unescape', 'json-escape',
      'base58-decode', 'base58-encode', 'base45-decode', 'base45-encode', 'ascii85-decode', 'ascii85-encode',
      'z85-decode', 'z85-encode', 'base91-decode', 'base91-encode',
      'quoted-printable-decode', 'quoted-printable-encode', 'mime-encoded-word-decoder', 'mime-encoded-word-encoder',
      'rot13', 'rot47',
    ],
    glossarySlugs: ['what-is-base64-encoding', 'what-is-a-url'],
  },
  {
    slug: 'compression',
    name: 'Compression & Decompression',
    title: 'Compression Tools — Decompress LZ-String, Gzip, Zlib, Brotli, LZ4',
    metaDescription:
      'Decompress and compress LZ-String, gzip, zlib, raw deflate, Brotli, LZ4 and Snappy data pasted as Base64 or hex. Free, nothing is uploaded.',
    intro: [
      'Compressed payloads usually reach you as text: an LZ-String value in a URL hash or localStorage, a gzip body Base64-encoded in a log line, a zlib blob in a cookie or message queue. These tools take that text form directly, so you do not need to save a binary file first.',
      'The prefix often tells you the format: gzip Base64 starts with H4sI, zlib with eJ or eN, and LZ-String output for compact JSON beginning {" starts with N4Ig. The gzip decoder also reads zlib and raw deflate, so start there when you are unsure.',
    ],
    toolSlugs: [
      'lz-string-decompress', 'lz-string-compress', 'gzip-decompress', 'gzip-compress', 'zlib-decompress',
      'zlib-compress', 'deflate-compress', 'brotli-decompress', 'lz4-decompress', 'snappy-decompress',
    ],
    glossarySlugs: ['what-is-lz-string'],
  },
  {
    slug: 'json',
    name: 'JSON Conversion & Repair',
    title: 'JSON Tools — Format, Repair and Convert JSON Online',
    metaDescription:
      'Format and validate JSON, repair almost-JSON from Python, Java, Go, Ruby, PHP and MongoDB, and convert JSON to and from YAML, CSV, XML and code literals.',
    intro: [
      'Most JSON problems are one of three things: the text is valid but unreadable (format it), it is almost JSON — a Python dict, a Java toString(), JSON5 with comments — and a strict parser rejects it (repair it), or it needs to become another format (convert it).',
      'The repair tools keep values exact: big integers stay as written, Python None becomes null, single quotes and trailing commas are fixed, and anything that cannot be converted safely is reported with its line and column instead of being guessed.',
    ],
    toolSlugs: [
      'json-formatter', 'json-validator', 'fix-json', 'python-dict-to-json', 'java-tostring-to-json', 'json5-to-json',
      'go-struct-to-json', 'php-array-to-json', 'ruby-hash-to-json', 'mongodb-shell-to-json', 'unescape-stringified-json',
      'json-to-python-dict', 'json-to-code-literal', 'json-to-yaml', 'yaml-to-json', 'json-to-csv', 'csv-to-json',
      'json-to-tsv', 'json-to-xml', 'xml-to-json', 'json-escape', 'json-unescape', 'jsonpath-evaluator',
    ],
    glossarySlugs: ['what-is-json', 'what-is-yaml', 'what-is-csv', 'what-is-xml'],
  },
  {
    slug: 'formatters',
    name: 'Formatters & Validators',
    title: 'Code Formatters & Validators — JSON, XML, SQL, CSS, HTML, JavaScript',
    metaDescription:
      'Beautify, minify and validate JSON, XML, SQL, CSS, HTML and JavaScript, and preview Markdown and HTML. Free online formatters that run in your browser.',
    intro: [
      'Formatters re-indent code so you can read it; minifiers do the reverse for production; validators tell you exactly where a syntax error is. Each one works on pasted text and keeps your input on your machine.',
      'Pairs are linked both ways — XML formatter and minifier, CSS beautifier and minifier — so you can switch direction without re-pasting.',
    ],
    toolSlugs: [
      'json-formatter', 'json-validator', 'xml-formatter', 'xml-minifier', 'sql-formatter', 'css-formatter',
      'css-minifier', 'html-formatter', 'javascript-formatter', 'javascript-minifier', 'javascript-validator',
      'markdown-preview', 'html-preview',
    ],
    glossarySlugs: ['what-is-json', 'what-is-xml', 'what-is-sql'],
  },
  {
    slug: 'converters',
    name: 'Data, Time & Number Converters',
    title: 'Data Converters — CSV, YAML, XML, Timestamps, Colors and Number Bases',
    metaDescription:
      'Convert between CSV, JSON, YAML and XML, Unix timestamps and dates, HEX/RGB/HSL colors, number bases, Roman numerals and durations. Free and client-side.',
    intro: [
      'Converters change representation without changing meaning: a table as CSV or JSON, a moment as a Unix timestamp or an ISO date, a color as HEX or HSL, a number in binary or hex.',
      'Where a conversion can lose information — CSV has no types, XML attributes have no JSON equivalent — the tool page explains what is kept and what is not.',
    ],
    toolSlugs: [
      'csv-to-json', 'json-to-csv', 'json-to-tsv', 'yaml-to-json', 'json-to-yaml', 'xml-to-json', 'json-to-xml',
      'markdown-to-html', 'html-to-text', 'html-to-jsx', 'unix-timestamp-converter', 'date-formatter',
      'seconds-to-hms', 'hms-to-seconds', 'color-converter', 'number-base-converter', 'decimal-to-roman',
      'roman-to-decimal', 'uuid-hex-converter',
    ],
    glossarySlugs: ['what-is-csv', 'what-is-yaml', 'what-is-a-unix-timestamp', 'what-is-a-color-code'],
  },
  {
    slug: 'regex',
    name: 'Regular Expressions',
    title: 'Regex Tools — Test and Generate Regular Expressions Online',
    metaDescription:
      'Test regular expressions against sample text with match positions and capture groups, or generate a pattern by selecting the text you want to match.',
    intro: [
      'The Regex Tester runs a JavaScript regular expression against your text and lists every match with its index and named groups. The Regex Generator works the other way: you select the parts of a sample you want to match and it builds the pattern.',
      'Patterns built in the generator export to PCRE2-compatible syntax; test them in the tester before pasting them into code, and remember that lookbehind and named-group syntax differ between engines.',
    ],
    toolSlugs: ['regex-tester', 'regex-generator'],
    glossarySlugs: ['what-is-a-regex'],
  },
  {
    slug: 'network',
    name: 'Network & Web Tools',
    title: 'Network Tools — URL Parser, CIDR Calculator, IP Inspector, HTTP Codes',
    metaDescription:
      'Parse URLs and query strings, calculate CIDR subnets, inspect IPv4 and IPv6 addresses, look up HTTP status codes and decode TLS certificates in your browser.',
    intro: [
      'Tools for the values you meet when debugging requests and infrastructure: URLs and their query parameters, subnets in CIDR notation, IPv4 and IPv6 addresses, HTTP status codes and X.509 certificates.',
      'None of them make network requests: a URL is parsed, not fetched, and a certificate is decoded from the PEM you paste, not from a live host.',
    ],
    toolSlugs: [
      'url-parser', 'url-decoder', 'url-encoder', 'cidr-calculator', 'ip-inspector', 'http-status-reference',
      'certificate-decoder', 'random-ip-generator', 'random-mac-generator',
    ],
    glossarySlugs: ['what-is-a-url', 'what-is-an-x509-certificate'],
  },
  {
    slug: 'diagrams',
    name: 'Diagram Encoding',
    title: 'Diagram Decoders — PlantUML, Kroki, Mermaid Live and draw.io',
    metaDescription:
      'Recover diagram source from PlantUML and Kroki image URLs, mermaid.live links and compressed draw.io / diagrams.net XML, or encode source into shareable links.',
    intro: [
      'Diagram services pack the diagram source into the URL or file: PlantUML and Kroki deflate it and use a URL-safe alphabet, mermaid.live stores pako-compressed JSON in the hash, and draw.io compresses each page of the XML.',
      'Decoding gives you the editable source back — useful when all you have is an image link in a wiki or ticket. The encoders produce links you can paste back into documentation.',
    ],
    toolSlugs: [
      'plantuml-decoder', 'plantuml-encoder', 'kroki-decoder', 'kroki-encoder', 'mermaid-live-decoder',
      'mermaid-live-encoder', 'drawio-decoder', 'drawio-encoder',
    ],
    glossarySlugs: [],
  },
  {
    slug: 'auth-security',
    name: 'Tokens, Auth & Security',
    title: 'Token & Auth Tools — JWT, SAML, Session Cookies, TOTP and Certificates',
    metaDescription:
      'Decode JWTs, SAML messages, Flask/Django/Rails session cookies, ASP.NET ViewState and Google Authenticator exports, and generate HMAC and TOTP codes locally.',
    intro: [
      'Authentication data is mostly encoded, not encrypted: a JWT payload, a SAML assertion or a signed session cookie can be read without the signing key. These tools decode them so you can check claims, expiry and audience while debugging.',
      'Because these values grant access, everything runs in your browser and nothing is logged or sent anywhere. Decoding is not verifying — a decoded token can still have an invalid signature.',
    ],
    toolSlugs: [
      'jwt-decoder', 'jwt-encoder', 'saml-decoder', 'saml-encoder', 'session-cookie-decoder', 'viewstate-decoder',
      'google-authenticator-export-decoder', 'google-authenticator-import-generator', 'totp-generator',
      'hmac-generator', 'certificate-decoder',
    ],
    glossarySlugs: ['what-is-a-jwt', 'what-is-an-x509-certificate', 'what-is-a-hash-function'],
  },
  {
    slug: 'serialization',
    name: 'Binary & Serialized Data',
    title: 'Serialized Data Viewers — MessagePack, CBOR, BSON, Protobuf, Pickle, PHP',
    metaDescription:
      'Decode MessagePack, CBOR, BSON and Protobuf to JSON, and inspect PHP serialize(), Java serialized objects and Python pickles without executing them.',
    intro: [
      'Binary serialization formats are compact but unreadable as text. Paste the bytes as Base64 or hex and these tools show the structure as JSON; the encoders go the other way for test fixtures.',
      'Language-native formats — Python pickle, Java serialization, PHP serialize() — can execute code when deserialized by their own runtimes. The viewers here parse them structurally and never run anything.',
    ],
    toolSlugs: [
      'messagepack-to-json', 'json-to-messagepack', 'cbor-to-json', 'json-to-cbor', 'bson-to-json', 'json-to-bson',
      'protobuf-decoder', 'php-unserialize', 'php-serialize', 'java-serialized-object-viewer', 'python-pickle-viewer',
      'source-map-decoder', 'base64-vlq-encoder',
    ],
    glossarySlugs: [],
  },
  {
    slug: 'generators',
    name: 'Developer Generators',
    title: 'Developer Generators — UUID, ULID, Nano ID, Hashes, Passwords, QR Codes',
    metaDescription:
      'Generate UUIDs, ULIDs, Nano IDs, SHA-256 and MD5 hashes, HMAC signatures, TOTP codes, passwords, random strings, test data and QR codes in your browser.',
    intro: [
      'Generators produce identifiers, test data and secrets. Random values come from the browser’s cryptographic random number generator (crypto.getRandomValues), so passwords and IDs are suitable for real use, not just placeholders.',
      'Pick the ID format by what you need: UUID v4 for maximum compatibility, ULID when IDs should sort by creation time, Nano ID when they must be short and URL-safe.',
    ],
    toolSlugs: [
      'uuid-generator', 'ulid-generator', 'nanoid-generator', 'hash-generator', 'hmac-generator', 'totp-generator',
      'random-password-generator', 'random-string-generator', 'random-number-generator', 'lorem-ipsum-generator',
      'qr-code-generator', 'random-ip-generator', 'random-mac-generator',
    ],
    glossarySlugs: ['what-is-a-uuid', 'what-is-a-hash-function'],
  },
  {
    slug: 'inspectors',
    name: 'Inspectors & Parsers',
    title: 'Inspectors & Parsers — Cron, JSONPath, Strings and URLs Explained',
    metaDescription:
      'Explain cron expressions in plain English, query JSON with JSONPath, count characters and bytes in a string, and break URLs and IP addresses into parts.',
    intro: [
      'Inspectors explain a value instead of transforming it: when a cron schedule will fire next, which nodes a JSONPath expression selects, how many bytes and code points a string really has.',
      'They are most useful in review — checking a schedule in a pull request or confirming that a query selects what you expect before it goes into code.',
    ],
    toolSlugs: ['cron-parser', 'jsonpath-evaluator', 'string-inspector', 'url-parser', 'ip-inspector'],
    glossarySlugs: ['what-is-a-cron-expression', 'what-is-json'],
  },
];

/** Breadcrumb / primary category resolution order (most specific first). */
const PRIMARY_ORDER = [
  'compression', 'diagrams', 'regex', 'json', 'serialization', 'auth-security',
  'encoding-decoding', 'formatters', 'converters', 'generators', 'network', 'inspectors',
];

export const CATEGORY_SLUG_MAP = new Map(TOOL_CATEGORIES.map((c) => [c.slug, c]));

export function categoryPath(slug: string): string {
  return `/tools/category/${slug}`;
}

export function categoriesForTool(toolSlug: string): ToolCategory[] {
  return TOOL_CATEGORIES.filter((c) => c.toolSlugs.includes(toolSlug));
}

export function primaryCategoryForTool(toolSlug: string): ToolCategory | undefined {
  for (const slug of PRIMARY_ORDER) {
    const c = CATEGORY_SLUG_MAP.get(slug);
    if (c?.toolSlugs.includes(toolSlug)) return c;
  }
  return categoriesForTool(toolSlug)[0];
}
