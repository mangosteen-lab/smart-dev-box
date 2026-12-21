/** Byte helpers shared by the codecs. Pure TypeScript, browser and Node. */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i;
  // base64url
  t['-'.charCodeAt(0)] = 62;
  t['_'.charCodeAt(0)] = 63;
  return t;
})();

/** Decodes standard or URL-safe Base64, with or without padding; whitespace is ignored. */
export function base64ToBytes(input: string): Uint8Array {
  const clean = input.replace(/[\s=]/g, '');
  if (clean.length % 4 === 1) throw new Error('Invalid Base64 length');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let o = 0;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const v = code < 128 ? B64_LOOKUP[code] : -1;
    if (v < 0) throw new Error(`Invalid Base64 character "${clean[i]}" at position ${i + 1}`);
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

export function bytesToBase64(bytes: Uint8Array, urlSafe = false, pad = !urlSafe): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64[n >> 18] + B64[(n >> 12) & 63] + (pad ? '==' : '');
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + (pad ? '=' : '');
  }
  return urlSafe ? out.replace(/\+/g, '-').replace(/\//g, '_') : out;
}

/** Hex with optional spaces, colons, `0x` or `\x` prefixes. */
export function hexToBytes(input: string): Uint8Array {
  const clean = input.replace(/0x|\\x|[\s:,]/gi, '');
  if (!/^[0-9a-f]*$/i.test(clean) || clean.length % 2) throw new Error('Invalid hex string');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

export function bytesToHex(bytes: Uint8Array, sep = ''): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(sep);
}

export const utf8Encode = (s: string): Uint8Array => new TextEncoder().encode(s);

/** UTF-8 decode; invalid sequences become U+FFFD unless `fatal`. */
export function utf8Decode(bytes: Uint8Array, fatal = false): string {
  return new TextDecoder('utf-8', { fatal }).decode(bytes);
}

export function latin1Decode(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return s;
}

export function isHexInput(input: string): boolean {
  const clean = input.replace(/0x|\\x|[\s:,]/gi, '');
  return clean.length > 0 && clean.length % 2 === 0 && /^[0-9a-f]+$/i.test(clean);
}

/**
 * Binary payloads arrive as text: hex (when it is clearly hex) or Base64 /
 * Base64url. Hex wins only for inputs made purely of hex digits with spacing
 * or prefixes, or of even length with no Base64-only letters.
 */
export function binaryFromText(input: string): { bytes: Uint8Array; encoding: 'hex' | 'base64' } {
  const t = input.trim();
  if (isHexInput(t)) return { bytes: hexToBytes(t), encoding: 'hex' };
  return { bytes: base64ToBytes(t), encoding: 'base64' };
}

/** True if the bytes are mostly printable UTF-8 text. */
export function looksLikeText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true;
  let text: string;
  try {
    text = utf8Decode(bytes, true);
  } catch {
    return false;
  }
  let printable = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c !== 127)) printable++;
  }
  return printable / [...text].length >= 0.95;
}

/** Bytes → readable string: UTF-8 text when it is text, otherwise Base64. */
export function displayBytes(bytes: Uint8Array): string {
  return looksLikeText(bytes) ? utf8Decode(bytes) : `base64:${bytesToBase64(bytes)}`;
}

/** Little helper for building binary output. */
export class ByteWriter {
  private buf = new Uint8Array(256);
  length = 0;

  private grow(n: number) {
    if (this.length + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.length + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
  }

  byte(b: number) {
    this.grow(1);
    this.buf[this.length++] = b & 0xff;
  }

  bytes(b: Uint8Array | number[]) {
    this.grow(b.length);
    this.buf.set(b, this.length);
    this.length += b.length;
  }

  uint(value: number, size: 1 | 2 | 4, littleEndian = false) {
    for (let i = 0; i < size; i++) {
      const shift = littleEndian ? i * 8 : (size - 1 - i) * 8;
      this.byte(Math.floor(value / 2 ** shift) & 0xff);
    }
  }

  float64(value: number, littleEndian = false) {
    const dv = new DataView(new ArrayBuffer(8));
    dv.setFloat64(0, value, littleEndian);
    this.bytes(new Uint8Array(dv.buffer));
  }

  bigint64(value: bigint, littleEndian = false) {
    const dv = new DataView(new ArrayBuffer(8));
    dv.setBigInt64(0, value, littleEndian);
    this.bytes(new Uint8Array(dv.buffer));
  }

  result(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

/** Sequential reader with bounds checks and offset-aware errors. */
export class ByteReader {
  pos = 0;
  private dv: DataView;

  constructor(readonly bytes: Uint8Array) {
    this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining() {
    return this.bytes.length - this.pos;
  }

  fail(msg: string, at = this.pos): never {
    throw new Error(`${msg} (at byte ${at})`);
  }

  need(n: number) {
    if (this.pos + n > this.bytes.length) this.fail(`Unexpected end of data: needed ${n} more byte(s)`);
  }

  u8(): number {
    this.need(1);
    return this.bytes[this.pos++];
  }

  peek(): number {
    return this.pos < this.bytes.length ? this.bytes[this.pos] : -1;
  }

  take(n: number): Uint8Array {
    this.need(n);
    const out = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }

  u16(le = false): number {
    this.need(2);
    const v = this.dv.getUint16(this.pos, le);
    this.pos += 2;
    return v;
  }

  i16(le = false): number {
    this.need(2);
    const v = this.dv.getInt16(this.pos, le);
    this.pos += 2;
    return v;
  }

  u32(le = false): number {
    this.need(4);
    const v = this.dv.getUint32(this.pos, le);
    this.pos += 4;
    return v;
  }

  i32(le = false): number {
    this.need(4);
    const v = this.dv.getInt32(this.pos, le);
    this.pos += 4;
    return v;
  }

  i64(le = false): bigint {
    this.need(8);
    const v = this.dv.getBigInt64(this.pos, le);
    this.pos += 8;
    return v;
  }

  u64(le = false): bigint {
    this.need(8);
    const v = this.dv.getBigUint64(this.pos, le);
    this.pos += 8;
    return v;
  }

  f32(le = false): number {
    this.need(4);
    const v = this.dv.getFloat32(this.pos, le);
    this.pos += 4;
    return v;
  }

  f64(le = false): number {
    this.need(8);
    const v = this.dv.getFloat64(this.pos, le);
    this.pos += 8;
    return v;
  }

  /** Unsigned LEB128 varint as bigint (protobuf, LZ4 sizes use the number form). */
  varint(): bigint {
    let result = BigInt(0);
    let shift = BigInt(0);
    for (let i = 0; i < 10; i++) {
      const b = this.u8();
      result |= BigInt(b & 0x7f) << shift;
      if (!(b & 0x80)) return result;
      shift += BigInt(7);
    }
    return this.fail('Varint longer than 10 bytes');
  }

  varintNumber(): number {
    const v = this.varint();
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) this.fail('Varint too large');
    return Number(v);
  }
}

/** bigint → JSON-safe value: a number when exact, otherwise the decimal string. */
export function bigToJson(v: bigint): number | string {
  return v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v.toString();
}

/** Classic 16-bytes-per-line hex dump with an ASCII column. */
export function hexDump(bytes: Uint8Array, limit = 64 * 1024): string {
  const lines: string[] = [];
  const n = Math.min(bytes.length, limit);
  for (let i = 0; i < n; i += 16) {
    const row = bytes.subarray(i, Math.min(i + 16, n));
    const hex = Array.from(row, (b) => b.toString(16).padStart(2, '0')).join(' ');
    const ascii = Array.from(row, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
    lines.push(`${i.toString(16).padStart(8, '0')}  ${hex.padEnd(47)}  ${ascii}`);
  }
  if (bytes.length > limit) lines.push(`… ${bytes.length - limit} more bytes`);
  return lines.join('\n');
}
