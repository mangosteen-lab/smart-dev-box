/**
 * Glossary articles (app/glossary/<slug>/page.tsx) and the tool pages each one
 * explains. Tool pages link back to their glossary entry, the tools index and
 * home page list them, and the sitemap reads them from here.
 */

export interface GlossaryTerm {
  slug: string;
  /** Link text, phrased as the question the article answers. */
  title: string;
  /** One-line summary shown in link lists. */
  desc: string;
  /** Tool page slugs (/tools/<slug>) this article explains. */
  toolSlugs: string[];
  /** Last significant content change (YYYY-MM-DD), when known. Feeds the sitemap lastmod. */
  updatedAt?: string;
}

export const GLOSSARY_TERMS: GlossaryTerm[] = [
  { slug: 'what-is-base64-encoding', title: 'What is Base64 encoding?', desc: 'Binary-to-text encoding used in email, HTTP and data URIs.', toolSlugs: ['base64-decoder', 'base64-encoder', 'base64-image-decoder'] },
  { slug: 'what-is-lz-string', title: 'What is LZ-String?', desc: 'JavaScript string compression for packing state into URLs and localStorage.', toolSlugs: ['lz-string-decompress', 'lz-string-compress'], updatedAt: '2026-12-23' },
  { slug: 'what-is-a-jwt', title: 'What is a JWT?', desc: 'Compact, signed token for transmitting authentication claims.', toolSlugs: ['jwt-decoder', 'jwt-encoder'] },
  { slug: 'what-is-json', title: 'What is JSON?', desc: 'Lightweight text format for structured data.', toolSlugs: ['json-formatter', 'json-validator', 'fix-json'] },
  { slug: 'what-is-xml', title: 'What is XML?', desc: 'Hierarchical markup language for structured data interchange.', toolSlugs: ['xml-formatter', 'xml-minifier', 'xml-to-json', 'json-to-xml'] },
  { slug: 'what-is-a-unix-timestamp', title: 'What is a Unix timestamp?', desc: 'Seconds elapsed since 1970-01-01 UTC — the universal time representation.', toolSlugs: ['unix-timestamp-converter', 'date-formatter'] },
  { slug: 'what-is-a-hash-function', title: 'What is a hash function?', desc: 'One-way function mapping any input to a fixed-length digest.', toolSlugs: ['hash-generator', 'hmac-generator'] },
  { slug: 'what-is-a-url', title: 'What is a URL?', desc: 'Address of a resource: scheme, host, path, query and fragment.', toolSlugs: ['url-parser', 'url-encoder', 'url-decoder'] },
  { slug: 'what-is-a-uuid', title: 'What is a UUID?', desc: '128-bit identifier formatted as 8-4-4-4-12 hex groups.', toolSlugs: ['uuid-generator', 'uuid-hex-converter', 'ulid-generator'] },
  { slug: 'what-is-a-cron-expression', title: 'What is a cron expression?', desc: 'Five-field string that schedules recurring tasks.', toolSlugs: ['cron-parser'] },
  { slug: 'what-is-a-regex', title: 'What is a regex?', desc: 'Pattern language for matching, searching and extracting text.', toolSlugs: ['regex-tester', 'regex-generator'] },
  { slug: 'what-is-an-x509-certificate', title: 'What is an X.509 certificate?', desc: 'Signed document binding a public key to an identity — the basis of HTTPS.', toolSlugs: ['certificate-decoder'] },
  { slug: 'what-is-csv', title: 'What is CSV?', desc: 'Plain-text tabular format with comma-separated fields.', toolSlugs: ['csv-to-json', 'json-to-csv', 'json-to-tsv'] },
  { slug: 'what-is-sql', title: 'What is SQL?', desc: 'Standard language for querying and managing relational databases.', toolSlugs: ['sql-formatter'] },
  { slug: 'what-is-yaml', title: 'What is YAML?', desc: 'Human-readable, indentation-based data serialisation format.', toolSlugs: ['yaml-to-json', 'json-to-yaml'] },
  { slug: 'what-is-a-color-code', title: 'What is a color code?', desc: 'HEX, RGB or HSL notation that identifies a color.', toolSlugs: ['color-converter'] },
];

export function glossaryForTool(toolSlug: string): GlossaryTerm[] {
  return GLOSSARY_TERMS.filter((t) => t.toolSlugs.includes(toolSlug));
}
