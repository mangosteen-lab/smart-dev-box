/**
 * Encoded text formats found in URLs, files and mail:
 * PlantUML / Kroki / Mermaid Live links, draw.io diagrams, SAML messages,
 * quoted-printable and MIME encoded-words, source map VLQ mappings.
 */
import { base64ToBytes, bytesToBase64, utf8Decode, utf8Encode } from './bytes';
import { compress, decompress, type StreamFormat } from './compress';

// ── PlantUML ────────────────────────────────────────────────────────────────

const PLANTUML_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const STD_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function translate(s: string, from: string, to: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const k = from.indexOf(s[i]);
    if (k < 0) throw new Error(`Invalid character "${s[i]}" at position ${i + 1}`);
    out += to[k];
  }
  return out;
}

/** Pulls the encoded part out of a full PlantUML server URL. */
export function plantumlPayload(input: string): string {
  const t = input.trim();
  const m = /\/(?:uml|png|svg|txt|img|proxy|map|eps|pdf)\/(~?[0-9A-Za-z\-_]+)/.exec(t);
  return m ? m[1] : t;
}

export async function plantumlDecode(input: string): Promise<string> {
  const payload = plantumlPayload(input);
  if (payload.startsWith('~h')) {
    const hex = payload.slice(2);
    return utf8Decode(Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16)));
  }
  const body = payload.replace(/^~1/, '');
  const bytes = base64ToBytes(translate(body, PLANTUML_ALPHABET, STD_ALPHABET));
  // The encoder zero-pads the last 3-byte group, so up to two trailing bytes are padding.
  let lastError: unknown;
  for (let trim = 0; trim <= 2 && trim < bytes.length; trim++) {
    for (const format of ['deflate-raw', 'deflate'] as StreamFormat[]) {
      try {
        return utf8Decode(await decompress(bytes.subarray(0, bytes.length - trim), format));
      } catch (err) {
        lastError = err;
      }
    }
  }
  throw lastError instanceof Error ? new Error(`Not a valid PlantUML encoding: ${lastError.message}`) : new Error('Not a valid PlantUML encoding');
}

export async function plantumlEncode(source: string): Promise<string> {
  const deflated = await compress(utf8Encode(source), 'deflate-raw');
  // PlantUML's alphabet maps 6-bit groups like Base64 but pads with zero bits, not "=".
  const padded = new Uint8Array(Math.ceil(deflated.length / 3) * 3);
  padded.set(deflated);
  return translate(bytesToBase64(padded, false, false), STD_ALPHABET, PLANTUML_ALPHABET);
}

// ── Kroki ───────────────────────────────────────────────────────────────────

export interface KrokiInfo {
  diagramType?: string;
  outputFormat?: string;
  source: string;
}

export async function krokiDecode(input: string): Promise<KrokiInfo> {
  const t = input.trim();
  const m = /^https?:\/\/[^/]+\/([\w-]+)\/([\w-]+)\/([A-Za-z0-9\-_=]+)\/?$/.exec(t);
  const payload = m ? m[3] : t;
  const bytes = base64ToBytes(payload);
  const source = utf8Decode(await decompress(bytes, 'deflate'));
  return m ? { diagramType: m[1], outputFormat: m[2], source } : { source };
}

export async function krokiEncode(source: string): Promise<string> {
  return bytesToBase64(await compress(utf8Encode(source), 'deflate'), true, false);
}

// ── Mermaid Live Editor ─────────────────────────────────────────────────────

export async function mermaidLiveDecode(input: string): Promise<{ format: 'pako' | 'base64'; state: unknown; code?: string }> {
  const t = input.trim();
  const m = /(pako|base64):([A-Za-z0-9\-_+/=]+)/.exec(t);
  if (!m) throw new Error('Expected a Mermaid Live link or a "pako:…" / "base64:…" state');
  const bytes = base64ToBytes(m[2]);
  const json = m[1] === 'pako' ? utf8Decode(await decompress(bytes, 'deflate')) : utf8Decode(bytes);
  let state: unknown;
  try {
    state = JSON.parse(json);
  } catch {
    return { format: m[1] as 'pako' | 'base64', state: json, code: json };
  }
  const code = state && typeof state === 'object' && typeof (state as { code?: unknown }).code === 'string'
    ? (state as { code: string }).code
    : undefined;
  return { format: m[1] as 'pako' | 'base64', state, code };
}

/** Builds a mermaid.live edit link for diagram code. */
export async function mermaidLiveEncode(code: string): Promise<string> {
  const state = {
    code,
    mermaid: JSON.stringify({ theme: 'default' }, null, 2),
    autoSync: true,
    updateDiagram: true,
  };
  const packed = bytesToBase64(await compress(utf8Encode(JSON.stringify(state)), 'deflate'), true, false);
  return `https://mermaid.live/edit#pako:${packed}`;
}

// ── draw.io / diagrams.net ──────────────────────────────────────────────────

/** Decodes every compressed <diagram> in an mxfile, or a bare compressed payload. */
export async function drawioDecode(input: string): Promise<string> {
  const t = input.trim();
  const decodeOne = async (payload: string) => {
    const raw = await decompress(base64ToBytes(payload.trim()), 'deflate-raw');
    return decodeURIComponent(utf8Decode(raw));
  };
  if (t.startsWith('<')) {
    const re = /(<diagram\b[^>]*>)([\s\S]*?)(<\/diagram>)/g;
    let found = 0;
    let out = '';
    let last = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      out += t.slice(last, m.index);
      const body = m[2].trim();
      // Uncompressed files already contain <mxGraphModel>.
      out += m[1] + (body.startsWith('<') ? m[2] : '\n' + (await decodeOne(body)) + '\n') + m[3];
      last = m.index + m[0].length;
      found++;
    }
    if (!found) throw new Error('No <diagram> element found');
    return out + t.slice(last);
  }
  const hash = /#R([A-Za-z0-9+/=%]+)/.exec(t);
  return decodeOne(hash ? decodeURIComponent(hash[1]) : t);
}

export async function drawioEncode(xml: string): Promise<string> {
  return bytesToBase64(await compress(utf8Encode(encodeURIComponent(xml.trim())), 'deflate-raw'));
}

// ── SAML ────────────────────────────────────────────────────────────────────

export interface SamlDecoded {
  parameter?: string;
  binding: 'redirect (deflated)' | 'post (base64)';
  xml: string;
}

/** Accepts a full URL, a query string, a form body or a bare SAMLRequest / SAMLResponse value. */
export async function samlDecode(input: string): Promise<SamlDecoded> {
  let value = input.trim();
  let parameter: string | undefined;
  const m = /(?:^|[?&\s])(SAMLRequest|SAMLResponse)=([^&\s]+)/.exec(value);
  if (m) {
    parameter = m[1];
    value = m[2];
  }
  if (/%[0-9a-f]{2}/i.test(value)) value = decodeURIComponent(value.replace(/\+/g, '%20'));
  const bytes = base64ToBytes(value.replace(/ /g, '+'));
  const asText = utf8Decode(bytes);
  if (asText.trimStart().startsWith('<')) return { parameter, binding: 'post (base64)', xml: asText };
  const xml = utf8Decode(await decompress(bytes, 'deflate-raw'));
  if (!xml.trimStart().startsWith('<')) throw new Error('Decoded data is not XML');
  return { parameter, binding: 'redirect (deflated)', xml };
}

export async function samlEncode(xml: string): Promise<{ redirect: string; post: string }> {
  const bytes = utf8Encode(xml.trim());
  return {
    redirect: encodeURIComponent(bytesToBase64(await compress(bytes, 'deflate-raw'))),
    post: bytesToBase64(bytes),
  };
}

// ── Quoted-printable and MIME encoded-words ─────────────────────────────────

function decodeCharset(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset.trim().toLowerCase()).decode(bytes);
  } catch {
    throw new Error(`Unsupported charset "${charset}"`);
  }
}

export function quotedPrintableDecode(input: string, charset = 'utf-8'): string {
  const body = input.replace(/=\r?\n/g, '');
  const out: number[] = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(body.substr(i + 1, 2))) {
      out.push(parseInt(body.substr(i + 1, 2), 16));
      i += 2;
    } else {
      const code = body.charCodeAt(i);
      if (code < 128) out.push(code);
      else out.push(...utf8Encode(c));
    }
  }
  return decodeCharset(new Uint8Array(out), charset);
}

/** RFC 2045 quoted-printable with 76-character soft-wrapped lines (LF line breaks for display). */
export function quotedPrintableEncode(input: string): string {
  const lines = input.split(/\r?\n/);
  return lines
    .map((line) => {
      const bytes = utf8Encode(line);
      let out = '';
      let col = 0;
      const emit = (piece: string) => {
        if (col + piece.length > 75) {
          out += '=\n';
          col = 0;
        }
        out += piece;
        col += piece.length;
      };
      bytes.forEach((b, i) => {
        const last = i === bytes.length - 1;
        const printable = (b >= 33 && b <= 126 && b !== 61) || ((b === 32 || b === 9) && !last);
        emit(printable ? String.fromCharCode(b) : '=' + b.toString(16).toUpperCase().padStart(2, '0'));
      });
      return out;
    })
    .join('\n');
}

const ENCODED_WORD = /=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g;

/** Decodes every =?charset?B|Q?…?= word; whitespace between adjacent words is dropped (RFC 2047). */
export function encodedWordsDecode(input: string): string {
  const joined = input.replace(/(\?=)\s+(=\?)/g, '$1$2');
  return joined.replace(ENCODED_WORD, (_, charset: string, enc: string, text: string) => {
    const cs = charset.replace(/\*.*$/, ''); // drop RFC 2231 language
    if (enc.toUpperCase() === 'B') return decodeCharset(base64ToBytes(text), cs);
    return quotedPrintableDecode(text.replace(/_/g, ' '), cs);
  });
}

/** UTF-8 B-encoded words, split so each word stays within 75 characters. */
export function encodedWordsEncode(input: string): string {
  if (/^[\x20-\x7e]*$/.test(input) && !input.includes('=?')) return input;
  const words: string[] = [];
  let chunk: number[] = [];
  const flush = () => {
    if (chunk.length) words.push(`=?UTF-8?B?${bytesToBase64(new Uint8Array(chunk))}?=`);
    chunk = [];
  };
  for (const ch of input) {
    const b = utf8Encode(ch);
    // 45 bytes → 60 Base64 chars + 12 for the wrapper.
    if (chunk.length + b.length > 45) flush();
    chunk.push(...b);
  }
  flush();
  return words.join('\n ');
}

// ── Source map VLQ ──────────────────────────────────────────────────────────

const VLQ_CHARS = STD_ALPHABET;

export function vlqDecode(segment: string): number[] {
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (let i = 0; i < segment.length; i++) {
    const digit = VLQ_CHARS.indexOf(segment[i]);
    if (digit < 0) throw new Error(`Invalid VLQ character "${segment[i]}"`);
    value += (digit & 31) * 2 ** shift;
    if (digit & 32) {
      shift += 5;
      if (shift > 50) throw new Error('VLQ value too large');
    } else {
      const negative = value % 2 === 1;
      value = Math.floor(value / 2);
      out.push(negative && value !== 0 ? -value : value);
      value = 0;
      shift = 0;
    }
  }
  if (shift) throw new Error('Truncated VLQ value');
  return out;
}

export function vlqEncode(values: number[]): string {
  let out = '';
  for (const v of values) {
    let n = v < 0 ? -v * 2 + 1 : v * 2;
    do {
      let digit = n % 32;
      n = Math.floor(n / 32);
      if (n > 0) digit |= 32;
      out += VLQ_CHARS[digit];
    } while (n > 0);
  }
  return out;
}

export interface MappingSegment {
  generatedLine: number;
  generatedColumn: number;
  source?: string | number;
  originalLine?: number;
  originalColumn?: number;
  name?: string | number;
}

/**
 * Decodes a source map's `mappings` into absolute positions (1-based lines,
 * 0-based columns, as browsers show them). Accepts a full source map JSON
 * (sources and names are resolved) or a bare mappings string.
 */
export function decodeMappings(input: string): MappingSegment[] {
  const t = input.trim();
  let mappings = t;
  let sources: string[] | undefined;
  let names: string[] | undefined;
  if (t.startsWith('{')) {
    const map = JSON.parse(t) as { mappings?: string; sources?: string[]; names?: string[]; sections?: unknown };
    if (map.sections) throw new Error('Indexed source maps (with "sections") are not supported');
    if (typeof map.mappings !== 'string') throw new Error('The source map has no "mappings" string');
    mappings = map.mappings;
    sources = map.sources;
    names = map.names;
  } else if (!/^[A-Za-z0-9+/,;]*$/.test(t)) {
    throw new Error('Expected a source map JSON or a mappings string');
  }
  const out: MappingSegment[] = [];
  let source = 0;
  let origLine = 0;
  let origCol = 0;
  let name = 0;
  mappings.split(';').forEach((line, lineIndex) => {
    let col = 0;
    if (!line) return;
    for (const seg of line.split(',')) {
      if (!seg) continue;
      const v = vlqDecode(seg);
      col += v[0];
      const entry: MappingSegment = { generatedLine: lineIndex + 1, generatedColumn: col };
      if (v.length >= 4) {
        source += v[1];
        origLine += v[2];
        origCol += v[3];
        entry.source = sources?.[source] ?? source;
        entry.originalLine = origLine + 1;
        entry.originalColumn = origCol;
      }
      if (v.length >= 5) {
        name += v[4];
        entry.name = names?.[name] ?? name;
      }
      out.push(entry);
    }
  });
  return out;
}
