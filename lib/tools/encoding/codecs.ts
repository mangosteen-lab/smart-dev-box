/**
 * Encode / decode tools for compressed, serialized and binary formats.
 * All of them run in the browser; parsers live in lib/codecs.
 */
import { registerTool } from '../registry';
import type { ToolResult } from '../types';
import {
  base64ToBytes,
  binaryFromText,
  bytesToBase64,
  bytesToHex,
  hexDump,
  isHexInput,
  looksLikeText,
  utf8Decode,
  utf8Encode,
} from '../../codecs/bytes';
import {
  FORMAT_LABELS,
  compress,
  decompress,
  decompressAuto,
  lz4Decompress,
  snappyDecompress,
  type StreamFormat,
} from '../../codecs/compress';
import {
  ascii85Decode,
  ascii85Encode,
  base45Decode,
  base45Encode,
  base58Decode,
  base58Encode,
  base91Decode,
  base91Encode,
  z85Decode,
  z85Encode,
} from '../../codecs/basen';
import {
  decodeMappings,
  drawioDecode,
  drawioEncode,
  encodedWordsDecode,
  encodedWordsEncode,
  krokiDecode,
  krokiEncode,
  mermaidLiveDecode,
  mermaidLiveEncode,
  plantumlDecode,
  plantumlEncode,
  quotedPrintableDecode,
  quotedPrintableEncode,
  samlDecode,
  samlEncode,
  vlqDecode,
  vlqEncode,
} from '../../codecs/text-formats';
import { javaDeserializeView, phpSerialize, phpUnserialize, pickleDisassemble } from '../../codecs/serialized';
import { decodeOtpMigration, decodeSessionCookie, decodeViewState, encodeOtpMigration } from '../../codecs/tokens';
import {
  bsonDecode,
  bsonEncode,
  cborDecode,
  cborEncode,
  msgpackDecode,
  msgpackEncode,
  protobufDecode,
} from '../../codecs/binary';
import { fromJson, toJson, type Decoded } from '../../codecs/json-io';

const CATEGORY = 'Encoding / Decoding' as const;

// ── Shared helpers ──────────────────────────────────────────────────────────

const fail = (err: unknown, fallback: string): ToolResult => ({
  output: '',
  error: err instanceof Error ? err.message : fallback,
});

/** Shows decoded bytes as text (JSON / XML highlighted) or a hex dump. */
function bytesResult(bytes: Uint8Array, header = ''): ToolResult {
  if (looksLikeText(bytes)) {
    const text = utf8Decode(bytes);
    const t = text.trim();
    let lang = 'text';
    if ((t.startsWith('{') || t.startsWith('[')) && isJson(t)) lang = 'json';
    else if (t.startsWith('<')) lang = 'xml';
    return { output: header && lang === 'text' ? `${header}\n\n${text}` : text, outputLanguage: lang };
  }
  return {
    output: `${header ? header + '\n' : ''}Binary data (${bytes.length} bytes):\n\n${hexDump(bytes)}`,
    outputLanguage: 'text',
  };
}

function isJson(s: string): boolean {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

const json = (v: Decoded): ToolResult => ({ output: toJson(v), outputLanguage: 'json' });

/** Text after an optional data: URI / quotes / whitespace cleanup. */
function cleanToken(input: string): string {
  return input.trim().replace(/^["']|["']$/g, '').replace(/^data:[^,]*;base64,/, '');
}

/** True if the input is (possibly URL-safe) Base64 whose decoded bytes start with `magic`. */
function base64StartsWith(input: string, magic: number[]): boolean {
  const t = cleanToken(input);
  if (t.length < 8 || !/^[A-Za-z0-9+/\-_=\s]+$/.test(t)) return false;
  try {
    const head = base64ToBytes(t.slice(0, 16).replace(/=+$/, '').slice(0, 12));
    return magic.every((b, i) => head[i] === b);
  } catch {
    return false;
  }
}

function hexStartsWith(input: string, magicHex: string): boolean {
  const t = input.trim();
  return isHexInput(t) && t.replace(/0x|\\x|[\s:,]/gi, '').toLowerCase().startsWith(magicHex);
}

/** Bytes from Base64 or hex input. */
function inputBytes(input: string): Uint8Array {
  return binaryFromText(cleanToken(input)).bytes;
}

/** Binary encoder output: Base64 first, hex below. */
function binaryOutput(bytes: Uint8Array, label: string): ToolResult {
  return {
    output: `${bytesToBase64(bytes)}\n\n// ${label}, ${bytes.length} bytes. Hex:\n// ${bytesToHex(bytes)}`,
    outputLanguage: 'text',
  };
}

// ── gzip / zlib / deflate / Brotli ──────────────────────────────────────────

const GZIP_KEYWORDS = ['gzip', 'zlib', 'deflate', 'inflate', 'gunzip', 'compress', 'base64', 'h4si', 'ejx', 'zip', 'pako'];

registerTool({
  id: 'gzip-decompress',
  name: 'Gzip / Zlib / Deflate Decompress',
  category: CATEGORY,
  description: 'Inflate Base64 or hex gzip, zlib or raw deflate data back to text (format detected automatically)',
  keywords: [...GZIP_KEYWORDS, 'decompress', 'decode', 'ungzip'],
  outputExtension: 'txt',
  detect: (input) => {
    if (base64StartsWith(input, [0x1f, 0x8b, 0x08])) return 0.96;
    if (hexStartsWith(input, '1f8b08')) return 0.93;
    // zlib header 78 01 / 78 5E / 78 9C / 78 DA
    const t = cleanToken(input);
    if (t.length >= 12 && /^eJ[w-z]|^eNo|^eF4|^eAE/.test(t) && base64StartsWith(t, [0x78])) return 0.9;
    return 0;
  },
  execute: async (input) => {
    try {
      return bytesResult((await decompressAuto(inputBytes(input))).bytes);
    } catch (err) {
      return fail(err, 'Decompression failed');
    }
  },
});

function compressTool(id: string, format: StreamFormat, name: string, prefix: string) {
  registerTool({
    id,
    name,
    category: CATEGORY,
    description: `Compress text with ${FORMAT_LABELS[format]} and encode it as Base64${prefix ? ` (starts with ${prefix})` : ''}`,
    keywords: [...GZIP_KEYWORDS, FORMAT_LABELS[format], 'compress', 'encode'],
    outputExtension: 'txt',
    detect: () => 0,
    execute: async (input) => {
      try {
        return { output: bytesToBase64(await compress(utf8Encode(input), format)), outputLanguage: 'text' };
      } catch (err) {
        return fail(err, 'Compression failed');
      }
    },
  });
}

compressTool('gzip-compress', 'gzip', 'Gzip Compress (Base64)', 'H4sI');
compressTool('zlib-compress', 'deflate', 'Zlib Compress (Base64)', 'eJ');
compressTool('deflate-compress', 'deflate-raw', 'Raw Deflate Compress (Base64)', '');

registerTool({
  id: 'brotli-decompress',
  name: 'Brotli Decompress',
  category: CATEGORY,
  description: 'Decompress Base64 or hex Brotli data (Content-Encoding: br) back to text, using the browser’s built-in decoder',
  keywords: ['brotli', 'br', 'decompress', 'content-encoding', 'base64', 'woff2'],
  outputExtension: 'txt',
  detect: () => 0, // Brotli has no magic number
  execute: async (input) => {
    try {
      return bytesResult(await decompress(inputBytes(input), 'brotli'));
    } catch (err) {
      return fail(err, 'Brotli decompression failed');
    }
  },
});

// ── LZ4 / Snappy ────────────────────────────────────────────────────────────

registerTool({
  id: 'lz4-decompress',
  name: 'LZ4 Decompress',
  category: CATEGORY,
  description: 'Decompress an LZ4 frame (.lz4 file, magic 04 22 4D 18) or raw LZ4 block given as Base64 or hex',
  keywords: ['lz4', 'decompress', 'frame', 'block', 'base64', 'hex', 'kafka'],
  outputExtension: 'txt',
  detect: (input) => (base64StartsWith(input, [0x04, 0x22, 0x4d, 0x18]) || hexStartsWith(input, '04224d18') ? 0.95 : 0),
  execute: (input) => {
    try {
      const { bytes, container } = lz4Decompress(inputBytes(input));
      return bytesResult(bytes, container === 'block' ? '// Decoded as a raw LZ4 block' : '');
    } catch (err) {
      return fail(err, 'LZ4 decompression failed');
    }
  },
});

registerTool({
  id: 'snappy-decompress',
  name: 'Snappy Decompress',
  category: CATEGORY,
  description: 'Decompress Snappy data (raw block or framed "sNaPpY" stream) given as Base64 or hex',
  keywords: ['snappy', 'snappy decompress', 'decompress', 'framed', 'base64', 'hex', 'kafka', 'leveldb', 'parquet'],
  outputExtension: 'txt',
  detect: (input) => (base64StartsWith(input, [0xff, 0x06, 0x00, 0x00, 0x73, 0x4e]) || hexStartsWith(input, 'ff060000734e6150705') ? 0.95 : 0),
  execute: (input) => {
    try {
      return bytesResult(snappyDecompress(inputBytes(input)).bytes);
    } catch (err) {
      return fail(err, 'Snappy decompression failed');
    }
  },
});

// ── Diagram links ───────────────────────────────────────────────────────────

const PLANTUML_URL = /^https?:\/\/[^\s/]+\/(?:plantuml\/)?(?:uml|png|svg|txt|img)\/~?[0-9A-Za-z\-_]{8,}/;

registerTool({
  id: 'plantuml-decode',
  name: 'PlantUML Decode',
  category: CATEGORY,
  description: 'Turn a PlantUML server URL or encoded string back into the diagram source',
  keywords: ['plantuml', 'decode', 'url', 'uml', 'diagram', 'deflate', 'plantuml server', 'svg', 'png'],
  outputExtension: 'puml',
  detect: (input) => (PLANTUML_URL.test(input.trim()) ? 0.97 : 0),
  execute: async (input) => {
    try {
      return { output: await plantumlDecode(input), outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'PlantUML decoding failed');
    }
  },
});

registerTool({
  id: 'plantuml-encode',
  name: 'PlantUML Encode',
  category: CATEGORY,
  description: 'Encode PlantUML source into the compressed string used in plantuml.com image URLs',
  keywords: ['plantuml', 'encode', 'url', 'uml', 'diagram', 'deflate', 'plantuml server'],
  outputExtension: 'txt',
  detect: (input) => (/^\s*@start(uml|mindmap|gantt|wbs|json|yaml|salt)\b[\s\S]*@end\1\s*$/.test(input) ? 0.9 : 0),
  execute: async (input) => {
    try {
      const code = await plantumlEncode(input);
      return {
        output: `${code}\n\nhttps://www.plantuml.com/plantuml/svg/${code}\nhttps://www.plantuml.com/plantuml/png/${code}\nhttps://www.plantuml.com/plantuml/uml/${code}`,
        outputLanguage: 'text',
      };
    } catch (err) {
      return fail(err, 'PlantUML encoding failed');
    }
  },
});

const KROKI_URL = /^https?:\/\/[^\s/]*kroki[^\s/]*\/[\w-]+\/[\w-]+\/[A-Za-z0-9\-_=]+/;

registerTool({
  id: 'kroki-decode',
  name: 'Kroki Decode',
  category: CATEGORY,
  description: 'Decode a Kroki diagram URL (deflate + Base64url) back into the diagram source',
  keywords: ['kroki', 'decode', 'url', 'diagram', 'graphviz', 'mermaid', 'plantuml', 'deflate'],
  outputExtension: 'txt',
  detect: (input) => (KROKI_URL.test(input.trim()) ? 0.97 : 0),
  execute: async (input) => {
    try {
      const r = await krokiDecode(input);
      const header = r.diagramType ? `// ${r.diagramType} diagram, rendered as ${r.outputFormat}\n\n` : '';
      return { output: header + r.source, outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'Kroki decoding failed');
    }
  },
});

registerTool({
  id: 'kroki-encode',
  name: 'Kroki Encode',
  category: CATEGORY,
  description: 'Encode diagram source for a Kroki GET URL (https://kroki.io/<type>/svg/<encoded>)',
  keywords: ['kroki', 'encode', 'url', 'diagram', 'graphviz', 'mermaid', 'deflate'],
  outputExtension: 'txt',
  detect: () => 0,
  execute: async (input) => {
    try {
      const code = await krokiEncode(input);
      const type = /^\s*@startuml/.test(input)
        ? 'plantuml'
        : /^\s*(di)?graph\b/i.test(input) && /[{]/.test(input)
          ? 'graphviz'
          : /^\s*(graph|flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|journey|mindmap|timeline)\b/.test(input)
            ? 'mermaid'
            : '<diagram-type>';
      return { output: `${code}\n\nhttps://kroki.io/${type}/svg/${code}`, outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'Kroki encoding failed');
    }
  },
});

registerTool({
  id: 'mermaid-live-decode',
  name: 'Mermaid Live Link Decode',
  category: CATEGORY,
  description: 'Extract the diagram code and settings from a mermaid.live link ("#pako:…" or "#base64:…")',
  keywords: ['mermaid', 'mermaid live', 'mermaid.live', 'pako', 'decode', 'url', 'diagram', 'link'],
  outputExtension: 'mmd',
  detect: (input) => (/(mermaid\.live|mermaid-js\.github\.io|mermaid\.ink)\S*#?(pako|base64):/.test(input) || /^\s*pako:eNp/.test(input) ? 0.97 : 0),
  execute: async (input) => {
    try {
      const r = await mermaidLiveDecode(input);
      if (!r.code) return json(r.state as Decoded);
      return {
        output: `${r.code}\n\n%% Full editor state (${r.format}):\n%% ${JSON.stringify(r.state)}`,
        outputLanguage: 'text',
      };
    } catch (err) {
      return fail(err, 'Mermaid link decoding failed');
    }
  },
});

registerTool({
  id: 'mermaid-live-encode',
  name: 'Mermaid Live Link Encode',
  category: CATEGORY,
  description: 'Turn Mermaid diagram code into a shareable mermaid.live editor link',
  keywords: ['mermaid', 'mermaid live', 'mermaid.live', 'pako', 'encode', 'url', 'diagram', 'link', 'share'],
  outputExtension: 'txt',
  detect: () => 0,
  execute: async (input) => {
    try {
      return { output: await mermaidLiveEncode(input), outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'Mermaid link encoding failed');
    }
  },
});

registerTool({
  id: 'drawio-decode',
  name: 'draw.io Diagram Decode',
  category: CATEGORY,
  description: 'Decompress the <diagram> data of a draw.io / diagrams.net file into readable mxGraphModel XML',
  keywords: ['drawio', 'draw.io', 'diagrams.net', 'mxfile', 'mxgraph', 'decompress', 'decode', 'xml', 'inflate'],
  outputExtension: 'xml',
  detect: (input) => {
    const t = input.trim();
    if (!/^<mxfile\b/.test(t) && !/^<diagram\b/.test(t)) return 0;
    return /<diagram\b[^>]*>\s*[A-Za-z0-9+/]{8}/.test(t) ? 0.96 : 0;
  },
  execute: async (input) => {
    try {
      return { output: await drawioDecode(input), outputLanguage: 'xml' };
    } catch (err) {
      return fail(err, 'draw.io decoding failed');
    }
  },
});

registerTool({
  id: 'drawio-encode',
  name: 'draw.io Diagram Encode',
  category: CATEGORY,
  description: 'Compress mxGraphModel XML into the encoded form draw.io stores inside <diagram>',
  keywords: ['drawio', 'draw.io', 'diagrams.net', 'mxfile', 'mxgraph', 'compress', 'encode', 'xml', 'deflate'],
  outputExtension: 'txt',
  detect: () => 0,
  execute: async (input) => {
    try {
      const xml = input.trim();
      if (!xml.startsWith('<')) return { output: '', error: 'Expected mxGraphModel XML' };
      const encoded = await drawioEncode(xml);
      return {
        output: `<mxfile><diagram id="${Math.random().toString(36).slice(2, 10)}" name="Page-1">${encoded}</diagram></mxfile>`,
        outputLanguage: 'xml',
      };
    } catch (err) {
      return fail(err, 'draw.io encoding failed');
    }
  },
});

// ── SAML ────────────────────────────────────────────────────────────────────

registerTool({
  id: 'saml-decode',
  name: 'SAML Decoder',
  category: CATEGORY,
  description: 'Decode a SAMLRequest / SAMLResponse (redirect binding with deflate, or POST binding Base64) into XML',
  keywords: ['saml', 'samlrequest', 'samlresponse', 'sso', 'decode', 'inflate', 'base64', 'xml', 'assertion', 'idp'],
  outputExtension: 'xml',
  detect: (input) => {
    const t = input.trim();
    if (/(?:^|[?&\s])SAML(Request|Response)=[A-Za-z0-9%+/=]{16}/.test(t)) return 0.98;
    // Base64 of "<samlp:" / "<saml2p:" / "<?xml" with a SAML namespace further in.
    if (/^PHNhbWxw|^PHNhbWwycD|^PHNhbWw6/.test(t)) return 0.96;
    return 0;
  },
  execute: async (input) => {
    try {
      const r = await samlDecode(input);
      return { output: prettyXml(r.xml), outputLanguage: 'xml' };
    } catch (err) {
      return fail(err, 'SAML decoding failed');
    }
  },
});

registerTool({
  id: 'saml-encode',
  name: 'SAML Encoder',
  category: CATEGORY,
  description: 'Encode SAML XML for the HTTP-Redirect binding (deflate + Base64 + URL-encode) and the POST binding (Base64)',
  keywords: ['saml', 'samlrequest', 'samlresponse', 'sso', 'encode', 'deflate', 'base64', 'xml'],
  outputExtension: 'txt',
  detect: () => 0,
  execute: async (input) => {
    try {
      if (!input.trim().startsWith('<')) return { output: '', error: 'Expected SAML XML' };
      const r = await samlEncode(input);
      return {
        output: `HTTP-Redirect binding (SAMLRequest=…):\n${r.redirect}\n\nHTTP-POST binding:\n${r.post}`,
        outputLanguage: 'text',
      };
    } catch (err) {
      return fail(err, 'SAML encoding failed');
    }
  },
});

/** Indents XML that arrives on one line; leaves already formatted XML alone. */
function prettyXml(xml: string): string {
  if (/\n\s*</.test(xml.trim())) return xml;
  let depth = 0;
  return xml
    .replace(/>\s*</g, '>\n<')
    .split('\n')
    .map((line) => {
      if (/^<\//.test(line)) depth = Math.max(0, depth - 1);
      const out = '  '.repeat(depth) + line;
      if (/^<[^!?/][^>]*[^/]>$/.test(line) && !/<\/[^>]+>$/.test(line)) depth++;
      return out;
    })
    .join('\n');
}

// ── Language serialization formats ──────────────────────────────────────────

const PHP_SERIALIZED = /^\s*(?:a:\d+:\{|O:\d+:"|s:\d+:"|i:-?\d+;|b:[01];|d:-?[\d.E+-]+;|N;)/;

registerTool({
  id: 'php-unserialize',
  name: 'PHP Unserialize',
  category: CATEGORY,
  description: 'Convert PHP serialize() output (arrays, objects, sessions) into readable JSON without running PHP',
  keywords: ['php', 'unserialize', 'serialize', 'serialized', 'decode', 'json', 'wordpress', 'session', 'laravel'],
  outputExtension: 'json',
  detect: (input) => {
    const t = input.trim();
    if (!/^(?:a:\d+:\{|O:\d+:")/.test(t)) return 0;
    try {
      phpUnserialize(t);
      return 0.97;
    } catch {
      return 0.4;
    }
  },
  execute: (input) => {
    try {
      return json(phpUnserialize(input));
    } catch (err) {
      return fail(err, 'Not valid PHP serialized data');
    }
  },
});

registerTool({
  id: 'php-serialize',
  name: 'PHP Serialize',
  category: CATEGORY,
  description: 'Convert JSON into PHP serialize() format; an object with a "__class" key becomes a PHP object',
  keywords: ['php', 'serialize', 'serialized', 'encode', 'json', 'wordpress'],
  outputExtension: 'txt',
  detect: () => 0,
  execute: (input) => {
    if (PHP_SERIALIZED.test(input)) return { output: '', error: 'This already looks like PHP serialized data: use PHP Unserialize' };
    try {
      return { output: phpSerialize(fromJson(input)), outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'PHP serialization failed');
    }
  },
});

registerTool({
  id: 'java-serialized-decode',
  name: 'Java Serialized Object Viewer',
  category: CATEGORY,
  description: 'Inspect a Java serialization stream (rO0AB… / AC ED 00 05) as JSON. Only parsed, never deserialized',
  keywords: ['java', 'serialized', 'serialization', 'objectinputstream', 'deserialize', 'ro0ab', 'aced0005', 'viewer', 'decode', 'ysoserial', 'gadget'],
  outputExtension: 'json',
  detect: (input) => {
    const t = cleanToken(input);
    if (/^rO0AB/.test(t)) return 0.98;
    if (/^H4sIAAAAAAAA/.test(t)) return 0; // gzip handles that first
    if (hexStartsWith(t, 'aced0005')) return 0.97;
    return 0;
  },
  execute: (input) => {
    try {
      const r = javaDeserializeView(inputBytes(input));
      const value: Decoded = { classes: r.classes, contents: r.contents.length === 1 ? r.contents[0] : r.contents };
      return json(value);
    } catch (err) {
      return fail(err, 'Not a Java serialization stream');
    }
  },
});

registerTool({
  id: 'pickle-disassemble',
  name: 'Python Pickle Viewer',
  category: CATEGORY,
  description: 'Disassemble a Python pickle (Base64 or hex) like pickletools.dis and flag dangerous imports. Never unpickled',
  keywords: ['python', 'pickle', 'unpickle', 'pickletools', 'disassemble', 'decode', 'viewer', 'gasv', 'joblib', 'security'],
  outputExtension: 'txt',
  detect: (input) => {
    const t = cleanToken(input);
    // PROTO 2–5: 80 02 / 80 03 / 80 04 95 / 80 05 95
    if (!/^gA[JNSU]/.test(t) && !/^80 ?0[2-5]/i.test(t)) return 0;
    try {
      pickleDisassemble(inputBytes(t));
      return 0.93;
    } catch {
      return 0;
    }
  },
  execute: (input) => {
    try {
      const r = pickleDisassemble(inputBytes(input));
      const lines: string[] = [];
      if (r.dangerous.length) {
        lines.push(`⚠ DANGEROUS: loading this pickle would call ${r.dangerous.join(', ')}. Do not unpickle it.`, '');
      }
      lines.push(`Protocol: ${r.protocol ?? '0/1 (text)'}`);
      lines.push(`Imports: ${r.globals.length ? r.globals.join(', ') : 'none'}`, '');
      lines.push(r.listing);
      return { output: lines.join('\n'), outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'Not a valid pickle');
    }
  },
});

// ── Tokens and cookies ──────────────────────────────────────────────────────

registerTool({
  id: 'otp-migration-decode',
  name: 'Google Authenticator Export Decoder',
  category: CATEGORY,
  description: 'Decode an otpauth-migration:// export link into otpauth:// URIs and secrets for each account',
  keywords: ['google authenticator', 'otpauth-migration', 'export', 'totp', '2fa', 'mfa', 'otp', 'secret', 'qr', 'migrate', 'decode'],
  outputExtension: 'json',
  detect: (input) => (/^\s*otpauth-migration:\/\/offline\?data=/i.test(input) ? 0.99 : 0),
  execute: (input) => {
    try {
      const r = decodeOtpMigration(input);
      return json(r as unknown as Decoded);
    } catch (err) {
      return fail(err, 'Not a valid Google Authenticator export');
    }
  },
});

registerTool({
  id: 'otp-migration-encode',
  name: 'Google Authenticator Export Encoder',
  category: CATEGORY,
  description: 'Bundle otpauth:// URIs (one per line) into an otpauth-migration:// link Google Authenticator can import',
  keywords: ['google authenticator', 'otpauth-migration', 'import', 'totp', '2fa', 'otp', 'encode', 'qr'],
  outputExtension: 'txt',
  detect: (input) => (/^\s*otpauth:\/\/(totp|hotp)\//i.test(input) ? 0.6 : 0),
  execute: (input) => {
    try {
      return { output: encodeOtpMigration(input), outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'Encoding failed');
    }
  },
});

const FLASK_COOKIE = /^(?:session=)?\.?[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,8}\.[A-Za-z0-9_-]{20,}$/;
const DJANGO_COOKIE = /^\.?[A-Za-z0-9_-]{8,}:[A-Za-z0-9]{4,8}:[A-Za-z0-9_-]{20,}$/;
const RAILS_COOKIE = /^(?:[\w-]+=)?[A-Za-z0-9+/=%]{12,}--[A-Za-z0-9+/=%]{16,}$/;

registerTool({
  id: 'session-cookie-decode',
  name: 'Session Cookie Decoder',
  category: CATEGORY,
  description: 'Decode Flask, Django, Rails (signed) and cookie-session cookies to see the session data. Signatures are not verified',
  keywords: ['flask', 'session', 'cookie', 'itsdangerous', 'django', 'rails', 'cookie-session', 'express', 'decode', 'signed cookie', 'marshal'],
  outputExtension: 'json',
  detect: (input) => {
    const t = input.trim();
    if (/^eyJ[\w-]*\.eyJ/.test(t)) return 0; // JWT
    // A 4–8 character middle part (the timestamp) tells Flask apart from a JWT.
    if (FLASK_COOKIE.test(t)) return /^(session=)?(\.eJ|eyJ)/.test(t) ? 0.97 : 0.5;
    if (DJANGO_COOKIE.test(t)) return /^(\.eJ|eyJ)/.test(t) ? 0.9 : 0.5;
    if (RAILS_COOKIE.test(t)) return /^([\w-]+=)?(BAh|eyJ)/.test(t) ? 0.92 : 0.4;
    return 0;
  },
  execute: async (input) => {
    try {
      return json((await decodeSessionCookie(input)) as unknown as Decoded);
    } catch (err) {
      return fail(err, 'Not a recognised session cookie');
    }
  },
});

registerTool({
  id: 'viewstate-decode',
  name: 'ASP.NET ViewState Decoder',
  category: CATEGORY,
  description: 'Decode an ASP.NET __VIEWSTATE value (/wE…) into readable JSON and show whether it carries a MAC',
  keywords: ['viewstate', '__viewstate', 'asp.net', 'aspnet', 'webforms', 'decode', 'objectstateformatter', 'mac', 'dotnet'],
  outputExtension: 'json',
  detect: (input) => {
    const t = input.trim();
    if (/__VIEWSTATE/.test(t)) return 0.95;
    return /^\/w[A-Za-z0-9+/]{10,}={0,2}$/.test(t.replace(/%2B/gi, '+').replace(/%2F/gi, '/').replace(/%3D/gi, '=')) ? 0.92 : 0;
  },
  execute: (input) => {
    try {
      return json(decodeViewState(input) as unknown as Decoded);
    } catch (err) {
      return fail(err, 'Not a valid ViewState');
    }
  },
});

// ── Binary serialization: MessagePack, CBOR, BSON, Protobuf ─────────────────

function binaryPair(opts: {
  id: string;
  name: string;
  label: string;
  keywords: string[];
  decode: (b: Uint8Array) => Decoded;
  encode: (v: Decoded) => Uint8Array;
  detect?: (input: string) => number;
}) {
  registerTool({
    id: `${opts.id}-decode`,
    name: `${opts.name} to JSON`,
    category: CATEGORY,
    description: `Decode ${opts.label} (Base64 or hex) into readable JSON`,
    keywords: [...opts.keywords, 'decode', 'to json', 'viewer', 'base64', 'hex', 'binary'],
    outputExtension: 'json',
    detect: opts.detect ?? (() => 0),
    execute: (input) => {
      try {
        return json(opts.decode(inputBytes(input)));
      } catch (err) {
        return fail(err, `Not valid ${opts.label}`);
      }
    },
  });
  registerTool({
    id: `${opts.id}-encode`,
    name: `JSON to ${opts.name}`,
    category: CATEGORY,
    description: `Encode JSON as ${opts.label}, shown as Base64 and hex`,
    keywords: [...opts.keywords, 'encode', 'from json', 'base64', 'hex', 'binary'],
    outputExtension: 'txt',
    detect: () => 0,
    execute: (input) => {
      try {
        return binaryOutput(opts.encode(fromJson(input)), opts.label);
      } catch (err) {
        return fail(err, `${opts.label} encoding failed`);
      }
    },
  });
}

binaryPair({
  id: 'msgpack',
  name: 'MessagePack',
  label: 'MessagePack',
  keywords: ['messagepack', 'msgpack', 'msg pack'],
  decode: msgpackDecode,
  encode: msgpackEncode,
});

binaryPair({
  id: 'cbor',
  name: 'CBOR',
  label: 'CBOR',
  keywords: ['cbor', 'rfc 8949', 'webauthn', 'cose', 'fido'],
  decode: cborDecode,
  encode: cborEncode,
  // Self-described CBOR tag D9 D9 F7
  detect: (input) => (base64StartsWith(input, [0xd9, 0xd9, 0xf7]) || hexStartsWith(input, 'd9d9f7') ? 0.9 : 0),
});

binaryPair({
  id: 'bson',
  name: 'BSON',
  label: 'BSON',
  keywords: ['bson', 'mongodb', 'mongo', 'binary json'],
  decode: bsonDecode,
  encode: bsonEncode,
});

registerTool({
  id: 'protobuf-decode',
  name: 'Protobuf Decoder (no schema)',
  category: CATEGORY,
  description: 'Decode raw Protocol Buffers bytes (Base64 or hex, gRPC frames too) into field numbers and values without a .proto file',
  keywords: ['protobuf', 'protocol buffers', 'proto', 'grpc', 'grpc-web', 'decode', 'decoder', 'wire format', 'no schema', 'raw', 'base64', 'hex'],
  outputExtension: 'json',
  detect: () => 0,
  execute: (input) => {
    try {
      const r = protobufDecode(inputBytes(input));
      const out = toJson(r.message);
      return {
        output: (r.grpc ? '// gRPC frame header removed\n' : '') + out,
        outputLanguage: r.grpc ? 'text' : 'json',
      };
    } catch (err) {
      return fail(err, 'Not a valid protobuf message');
    }
  },
});

// ── Base-N text encodings ───────────────────────────────────────────────────

function textCodecPair(opts: {
  id: string;
  name: string;
  keywords: string[];
  encode: (b: Uint8Array) => string;
  decode: (s: string) => Uint8Array;
  detect?: (input: string) => number;
  note?: string;
}) {
  registerTool({
    id: `${opts.id}-encode`,
    name: `${opts.name} Encode`,
    category: CATEGORY,
    description: `Encode text (UTF-8) as ${opts.name}${opts.note ? ` ${opts.note}` : ''}`,
    keywords: [...opts.keywords, 'encode', 'encoder'],
    outputExtension: 'txt',
    detect: () => 0,
    execute: (input) => {
      try {
        return { output: opts.encode(utf8Encode(input)), outputLanguage: 'text' };
      } catch (err) {
        return fail(err, `${opts.name} encoding failed`);
      }
    },
  });
  registerTool({
    id: `${opts.id}-decode`,
    name: `${opts.name} Decode`,
    category: CATEGORY,
    description: `Decode ${opts.name} back to text (binary results are shown as a hex dump)`,
    keywords: [...opts.keywords, 'decode', 'decoder'],
    outputExtension: 'txt',
    detect: opts.detect ?? (() => 0),
    execute: (input) => {
      try {
        return bytesResult(opts.decode(input.trim()));
      } catch (err) {
        return fail(err, `Not valid ${opts.name}`);
      }
    },
  });
}

textCodecPair({
  id: 'base58',
  name: 'Base58',
  keywords: ['base58', 'bitcoin', 'btc', 'ipfs', 'solana', 'address', 'cid'],
  encode: base58Encode,
  decode: base58Decode,
  note: '(Bitcoin alphabet)',
});

textCodecPair({
  id: 'base45',
  name: 'Base45',
  keywords: ['base45', 'rfc 9285', 'hc1', 'eu dcc', 'covid certificate', 'qr'],
  encode: base45Encode,
  decode: base45Decode,
  detect: (input) => (/^HC1:[0-9A-Z $%*+\-./:]{20,}$/.test(input.trim()) ? 0.95 : 0),
});

textCodecPair({
  id: 'ascii85',
  name: 'Ascii85',
  keywords: ['ascii85', 'base85', 'btoa', 'adobe', 'pdf', 'postscript'],
  encode: (b) => ascii85Encode(b),
  decode: ascii85Decode,
  detect: (input) => (/^<~[!-uz\s]+~>$/.test(input.trim()) ? 0.97 : 0),
  note: '(Adobe <~ ~> format)',
});

textCodecPair({
  id: 'z85',
  name: 'Z85',
  keywords: ['z85', 'zeromq', 'base85', 'zmq'],
  encode: (b) => {
    // Z85 needs whole 4-byte groups; say so instead of padding silently.
    if (b.length % 4) throw new Error(`Z85 needs a multiple of 4 bytes; the input is ${b.length} bytes`);
    return z85Encode(b);
  },
  decode: z85Decode,
  note: '(ZeroMQ)',
});

textCodecPair({
  id: 'base91',
  name: 'basE91',
  keywords: ['base91', 'base 91', 'base-91'],
  encode: base91Encode,
  decode: base91Decode,
});

// ── Mail encodings ──────────────────────────────────────────────────────────

registerTool({
  id: 'quoted-printable-decode',
  name: 'Quoted-Printable Decode',
  category: CATEGORY,
  description: 'Decode quoted-printable email bodies (=C3=A9, soft line breaks) back to UTF-8 text',
  keywords: ['quoted-printable', 'quoted printable', 'qp', 'email', 'mime', 'decode', 'eml', '=c3=a9', '=3d'],
  outputExtension: 'txt',
  detect: (input) => {
    const escapes = (input.match(/=[0-9A-F]{2}/g) ?? []).length;
    if (escapes < 3) return 0;
    const softBreaks = /=\r?\n/.test(input);
    return softBreaks || /=[CDEF][0-9A-F]=[89AB][0-9A-F]/.test(input) ? 0.85 : 0.4;
  },
  execute: (input) => {
    try {
      return { output: quotedPrintableDecode(input), outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'Quoted-printable decoding failed');
    }
  },
});

registerTool({
  id: 'quoted-printable-encode',
  name: 'Quoted-Printable Encode',
  category: CATEGORY,
  description: 'Encode text as quoted-printable (RFC 2045) with 76-character soft-wrapped lines',
  keywords: ['quoted-printable', 'quoted printable', 'qp', 'email', 'mime', 'encode'],
  outputExtension: 'txt',
  detect: () => 0,
  execute: (input) => ({ output: quotedPrintableEncode(input), outputLanguage: 'text' }),
});

registerTool({
  id: 'mime-header-decode',
  name: 'MIME Encoded-Word Decode',
  category: CATEGORY,
  description: 'Decode email header encoded-words like =?UTF-8?B?…?= and =?ISO-8859-1?Q?…?= into text',
  keywords: ['mime', 'encoded-word', 'rfc 2047', 'email header', 'subject', '=?utf-8?b?', '=?utf-8?q?', 'decode'],
  outputExtension: 'txt',
  detect: (input) => (/=\?[\w.:-]+(\*[\w-]+)?\?[BbQq]\?[^?\s]*\?=/.test(input) ? 0.97 : 0),
  execute: (input) => {
    try {
      return { output: encodedWordsDecode(input), outputLanguage: 'text' };
    } catch (err) {
      return fail(err, 'Encoded-word decoding failed');
    }
  },
});

registerTool({
  id: 'mime-header-encode',
  name: 'MIME Encoded-Word Encode',
  category: CATEGORY,
  description: 'Encode non-ASCII text for an email header as =?UTF-8?B?…?= encoded-words',
  keywords: ['mime', 'encoded-word', 'rfc 2047', 'email header', 'subject', 'encode'],
  outputExtension: 'txt',
  detect: () => 0,
  execute: (input) => ({ output: encodedWordsEncode(input), outputLanguage: 'text' }),
});

// ── Source map VLQ ──────────────────────────────────────────────────────────

registerTool({
  id: 'sourcemap-decode',
  name: 'Source Map Mappings Decoder',
  category: CATEGORY,
  description: 'Decode the Base64 VLQ "mappings" of a source map into generated → original positions',
  keywords: ['source map', 'sourcemap', 'vlq', 'base64 vlq', 'mappings', 'decode', 'debug', 'map file'],
  outputExtension: 'txt',
  detect: (input) => {
    const t = input.trim();
    return t.startsWith('{') && /"version"\s*:\s*3/.test(t) && /"mappings"\s*:\s*"/.test(t) ? 0.94 : 0;
  },
  execute: (input) => {
    try {
      const t = input.trim();
      // A single segment like "AAgBC" decodes to its numbers.
      if (/^[A-Za-z0-9+/]+$/.test(t) && !t.includes(';') && t.length < 40) {
        return { output: `[${vlqDecode(t).join(', ')}]`, outputLanguage: 'json' };
      }
      const segs = decodeMappings(t);
      const lines = segs.map((s) => {
        const gen = `${s.generatedLine}:${s.generatedColumn}`;
        if (s.originalLine === undefined) return `${gen.padEnd(10)} (no source)`;
        return `${gen.padEnd(10)} → ${s.source}:${s.originalLine}:${s.originalColumn}${s.name !== undefined ? `  ${s.name}` : ''}`;
      });
      return {
        output: `// ${segs.length} mappings: generated line:column → source:line:column  name\n${lines.join('\n')}`,
        outputLanguage: 'text',
      };
    } catch (err) {
      return fail(err, 'Source map decoding failed');
    }
  },
});

registerTool({
  id: 'vlq-encode',
  name: 'Base64 VLQ Encode',
  category: CATEGORY,
  description: 'Encode comma- or space-separated integers as a source map Base64 VLQ segment',
  keywords: ['vlq', 'base64 vlq', 'source map', 'sourcemap', 'encode', 'mappings'],
  outputExtension: 'txt',
  detect: () => 0,
  execute: (input) => {
    const nums = input.replace(/[[\]]/g, '').split(/[\s,]+/).filter(Boolean).map(Number);
    if (!nums.length || nums.some((n) => !Number.isInteger(n))) return { output: '', error: 'Enter integers separated by commas or spaces' };
    return { output: vlqEncode(nums), outputLanguage: 'text' };
  },
});
