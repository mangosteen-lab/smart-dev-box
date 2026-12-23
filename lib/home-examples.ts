/**
 * One-click examples under the home page input. Each value must be detected as
 * `expectedToolId` (checked in __tests__/seo-content.test.ts), so the button
 * always lands on a working tool.
 */
export interface HomeExample {
  label: string;
  hint: string;
  value: string;
  expectedToolId: string;
}

export const HOME_EXAMPLES: HomeExample[] = [
  {
    label: 'JSON',
    expectedToolId: 'json-formatter',
    hint: 'Format / inspect',
    value: '{"user":{"id":42,"name":"Ada Lovelace","roles":["admin","editor"],"active":true}}',
  },
  {
    label: 'LZ-String',
    expectedToolId: 'lz-string-decompress',
    hint: 'Decompress',
    value: 'N4IgLgFgpgtlIC4QBMCGAnA1iANCANqgJ4D2ArmIiAOboCWyuIAZnfmFOgM6IDaIJAA5QAdk1RcudaiKjIAtGBLy4IALoBfIA',
  },
  {
    label: 'Base64',
    expectedToolId: 'base64-decode',
    hint: 'Decode',
    value: 'SGVsbG8gZnJvbSBTbWFydERldkJveA==',
  },
  {
    label: 'JWT',
    expectedToolId: 'jwt-inspector',
    hint: 'Inspect claims',
    value: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
  },
  {
    label: 'URL',
    expectedToolId: 'url-parser',
    hint: 'Parse & inspect',
    value: 'https://api.example.com/v2/users?page=1&limit=20&sort=created_at#results',
  },
  {
    label: 'Timestamp',
    expectedToolId: 'unix-timestamp',
    hint: 'Convert to date',
    value: '1716825600',
  },
  {
    label: 'UUID',
    expectedToolId: 'uuid-hex-converter',
    hint: 'Inspect',
    value: '550e8400-e29b-41d4-a716-446655440000',
  },
  {
    label: 'SQL',
    expectedToolId: 'sql-formatter',
    hint: 'Format',
    value: 'SELECT u.id,u.name,COUNT(o.id) AS orders FROM users u LEFT JOIN orders o ON o.user_id=u.id WHERE u.active=1 GROUP BY u.id ORDER BY orders DESC LIMIT 10',
  },
  {
    label: 'XML',
    expectedToolId: 'xml-formatter',
    hint: 'Format',
    value: '<catalog><book id="1"><title>Design Patterns</title><author>GoF</author><price>49.99</price></book></catalog>',
  },
  {
    label: 'Gzip',
    expectedToolId: 'gzip-decompress',
    hint: 'Decompress',
    value: 'H4sIAAAAAAAAA6tWSi1LzStRslLKL0pJLdJLLkpNLElNUdJRykxRsjI0MDHSUSrJL0nMUbIytdSzrAUANY0Z8TAAAAA=',
  },
];

/** The detection the home input acts on: the best confident match, ignoring the section splitter. */
export function topDetection<T extends { toolId: string; confidence: number }>(results: T[]): T | undefined {
  return results.find((r) => r.confidence >= 0.3 && r.toolId !== 'extract-sections');
}
