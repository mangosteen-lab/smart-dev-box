/** @jest-environment node */
// Every example shown on a page must actually work: these run each one through
// the real tool, the same way the page does at build time.
import '../lib/tools';
import { executeTool, getToolById, runDetection } from '../lib/tools/registry';
import { TOOL_SEO_DATA, type ToolExample, type ToolSeoData } from '../lib/tools/seo-data';
import { convert, jsonToCode } from '../lib/jsonish';
import { HOME_EXAMPLES, topDetection } from '../lib/home-examples';
import { decompressLzFromPaste, lzCandidates } from '../lib/tools/encoding';
import { compressToBase64, compressToEncodedURIComponent } from 'lz-string';

function examplesOf(page: ToolSeoData): ToolExample[] {
  const list = [...(page.examples ?? [])];
  if (page.exampleInput && !list.some((e) => e.input === page.exampleInput)) {
    list.push({ label: 'exampleInput', input: page.exampleInput });
  }
  return list;
}

async function runExample(page: ToolSeoData, ex: ToolExample): Promise<{ ok: boolean; output: string; error?: string }> {
  if (page.id === 'fix-json') {
    const r = convert(ex.input, { dialect: page.preset?.dialect });
    return r.ok ? { ok: true, output: r.output } : { ok: false, output: '', error: r.error };
  }
  if (page.id === 'json-to-code') {
    const r = jsonToCode(ex.input, { target: page.preset?.target ?? 'python', stringLanguage: page.preset?.stringLanguage });
    return r.ok ? { ok: true, output: r.output } : { ok: false, output: '', error: r.error };
  }
  const r = await executeTool(ex.toolId ?? page.id, ex.input, ex.options);
  return { ok: !r.error && !!r.output, output: r.output, error: r.error };
}

// Codecs that need browser-only APIs (CompressionStream for brotli etc.) may not run in Node.
// lib/codecs/compress.ts reports a missing stream format as "This browser cannot decompress X yet" (e.g. Brotli on Node 20).
const NODE_UNAVAILABLE = /cannot (de)?compress .+ yet|not supported in this (browser|environment)|is not defined|CompressionStream/i;

const cases = TOOL_SEO_DATA.flatMap((page) => examplesOf(page).map((ex) => [page.slug, ex.label, page, ex] as const));

describe('tool page examples', () => {
  test.each(cases)('%s › %s produces output', async (_slug, _label, page, ex) => {
    expect(getToolById(ex.toolId ?? page.id)).toBeDefined();
    const r = await runExample(page, ex);
    if (!r.ok && r.error && NODE_UNAVAILABLE.test(r.error)) return;
    expect(r.error).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(r.output.trim().length).toBeGreaterThan(0);
  });

  test('example labels are unique within a page', () => {
    for (const page of TOOL_SEO_DATA) {
      const labels = (page.examples ?? []).map((e) => e.label);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  test('troubleshooting entries are complete and distinct', () => {
    for (const page of TOOL_SEO_DATA) {
      const items = page.troubleshooting ?? [];
      for (const t of items) {
        expect(t.problem.trim()).not.toBe('');
        expect(t.fix.length).toBeGreaterThan(40);
      }
      expect(new Set(items.map((t) => t.problem)).size).toBe(items.length);
    }
  });
});

describe('priority pages carry the improved content', () => {
  const PRIORITY = [
    'lz-string-decompress', 'lz-string-compress', 'java-tostring-to-json', 'json-to-python-dict', 'fix-json',
    'drawio-decoder', 'gzip-decompress', 'plantuml-decoder', 'python-dict-to-json', 'regex-generator', 'regex-tester',
  ];
  test.each(PRIORITY)('%s has several examples, limitations and a recent update date', (slug) => {
    const page = TOOL_SEO_DATA.find((p) => p.slug === slug)!;
    expect(page).toBeDefined();
    expect((page.examples ?? []).length).toBeGreaterThanOrEqual(2);
    expect(page.limitations?.length ?? 0).toBeGreaterThan(0);
    expect(page.updatedAt).toBe('2026-12-23');
  });

  test('specific outputs are what the page text promises', async () => {
    const page = (slug: string) => TOOL_SEO_DATA.find((p) => p.slug === slug)!;
    const lz = page('lz-string-decompress');
    for (const ex of lz.examples!) {
      const r = await executeTool('lz-string-decompress', ex.input);
      expect(r.error).toBeUndefined();
      expect(r.output.length).toBeGreaterThan(10);
    }
    const tester = page('regex-tester').examples!.find((e) => e.label.startsWith('Named groups'))!;
    const r = await executeTool('regex-tester', tester.input, tester.options);
    expect(r.output).toContain('2 match(es)');
    expect(r.output).toContain('"year":"2026"');
    const boto = page('python-dict-to-json').examples!.find((e) => e.label === 'boto3 response')!;
    const c = convert(boto.input, { dialect: 'python' });
    expect(c.ok && c.output).toContain('"2024-05-01T08:30:00Z"');
    expect(c.ok && c.warnings).toEqual([]);
  });
});

describe('home page examples', () => {
  test.each(HOME_EXAMPLES.map((e) => [e.label, e] as const))('%s is detected as its tool and runs', async (_label, ex) => {
    expect(getToolById(ex.expectedToolId)).toBeDefined();
    expect(topDetection(runDetection(ex.value))?.toolId).toBe(ex.expectedToolId);
    const r = await executeTool(ex.expectedToolId, ex.value);
    expect(r.error).toBeUndefined();
    expect(r.output.trim()).not.toBe('');
  });

  test('labels are unique', () => {
    expect(new Set(HOME_EXAMPLES.map((e) => e.label)).size).toBe(HOME_EXAMPLES.length);
  });
});

describe('LZ-String decompress accepts real-world pastes', () => {
  const data = JSON.stringify({ theme: 'dark', fontSize: 14, panels: ['editor', 'preview'] });
  const uri = compressToEncodedURIComponent(data);
  const b64 = compressToBase64(data);

  test.each([
    ['bare URL-safe value', uri],
    ['bare Base64 value', b64],
    ['quoted value', `"${uri}"`],
    ['hash fragment link', `https://app.example.com/#${uri}`],
    ['hash route with Base64 containing "/"', `https://app.example.com/#/s/${b64}`],
    ['query parameter', `https://app.example.com/view?state=${uri}&v=2`],
    ['percent-encoded query parameter', `https://app.example.com/?state=${encodeURIComponent(b64)}`],
    ['"+" turned into spaces', uri.replace(/\+/g, ' ')],
  ])('%s', (_name, input) => {
    expect(decompressLzFromPaste(input)?.text).toBe(data);
  });

  test('a playground-style #code/ link', async () => {
    const code = "const greeting: string = 'hello';\nconsole.log(greeting);";
    const r = await executeTool('lz-string-decompress', `https://www.typescriptlang.org/play?#code/${compressToEncodedURIComponent(code)}`);
    expect(r.output).toBe(code);
  });

  test('JSON results are reported as JSON', async () => {
    const r = await executeTool('lz-string-decompress', uri);
    expect(r.outputLanguage).toBe('json');
  });

  test('garbage gives an actionable error instead of junk', async () => {
    const r = await executeTool('lz-string-decompress', 'this is definitely not compressed');
    expect(r.output).toBe('');
    expect(r.error).toMatch(/Not a valid LZ-String value/);
  });

  test('candidate list keeps the original input first and has no duplicates', () => {
    const list = lzCandidates(`https://x.test/?a=${uri}`);
    expect(list[0]).toBe(`https://x.test/?a=${uri}`);
    expect(new Set(list).size).toBe(list.length);
  });
});

describe('JWT detector', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
  const detects = (input: string) => getToolById("jwt-inspector")!.detect(input);

  test('detects a real JWT', () => {
    expect(detects(jwt)).toBeGreaterThan(0.5);
  });

  test.each([
    'https://api.example.com/v1/users?id=42',
    'www.example.co.uk',
    'image.min.js',
    'a.b.c',
  ])('does not claim %s', (input) => {
    expect(detects(input)).toBe(0);
  });
});

describe('regex tester', () => {
  test('patterns that match the empty string terminate and are listed', async () => {
    const r = await executeTool('regex-tester', 'aaa', { pattern: 'a*', flags: 'g' });
    expect(r.error).toBeUndefined();
    expect(r.output).toContain('2 match(es)');
  });

  test('numbered captures are shown', async () => {
    const r = await executeTool('regex-tester', 'v1.2.3', { pattern: 'v(\\d+)\\.(\\d+)\\.(\\d+)', flags: 'g' });
    expect(r.output).toContain('$1="1", $2="2", $3="3"');
  });

  test('invalid patterns report an error', async () => {
    const r = await executeTool('regex-tester', 'abc', { pattern: '(', flags: 'g' });
    expect(r.error).toBeDefined();
  });
});
