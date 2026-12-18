/** MessagePack, CBOR, BSON and schemaless Protocol Buffers. */
import { ByteReader, ByteWriter, bigToJson, bytesToBase64, bytesToHex, utf8Decode, utf8Encode } from './bytes';
import type { Decoded } from './json-io';

const MAX_DEPTH = 512;
const MAX_ITEMS = 50_000_000;

function checkCount(n: number, r: ByteReader) {
  if (n > MAX_ITEMS || n > r.remaining * 8 + 1) r.fail(`Implausible item count ${n}`);
}

/** Integer-like keys would be reordered by a JS object, so they keep a Map. */
function plainKey(k: Decoded): boolean {
  return typeof k === 'string' && !/^(0|[1-9]\d*)$/.test(k);
}

/** Objects for ordinary string keys, Maps otherwise (printed in order with stringified keys). */
function buildMap(pairs: [Decoded, Decoded][]): Decoded {
  if (pairs.every(([k]) => plainKey(k))) {
    const o: { [key: string]: Decoded } = {};
    for (const [k, v] of pairs) o[k as string] = v;
    return o;
  }
  return new Map(pairs);
}

// ── MessagePack ─────────────────────────────────────────────────────────────

export function msgpackDecode(bytes: Uint8Array): Decoded {
  const r = new ByteReader(bytes);
  const v = mpValue(r, 0);
  if (r.remaining) r.fail(`${r.remaining} extra byte(s) after the value`);
  return v;
}

function mpValue(r: ByteReader, depth: number): Decoded {
  if (depth > MAX_DEPTH) r.fail('Nesting too deep');
  const at = r.pos;
  const b = r.u8();
  if (b <= 0x7f) return b;
  if (b >= 0xe0) return b - 0x100;
  if ((b & 0xf0) === 0x80) return mpMap(r, b & 0x0f, depth);
  if ((b & 0xf0) === 0x90) return mpArray(r, b & 0x0f, depth);
  if ((b & 0xe0) === 0xa0) return utf8Decode(r.take(b & 0x1f));
  switch (b) {
    case 0xc0:
      return null;
    case 0xc2:
      return false;
    case 0xc3:
      return true;
    case 0xc4:
      return r.take(r.u8()).slice();
    case 0xc5:
      return r.take(r.u16()).slice();
    case 0xc6:
      return r.take(r.u32()).slice();
    case 0xc7:
      return mpExt(r, r.u8());
    case 0xc8:
      return mpExt(r, r.u16());
    case 0xc9:
      return mpExt(r, r.u32());
    case 0xca:
      return r.f32();
    case 0xcb:
      return r.f64();
    case 0xcc:
      return r.u8();
    case 0xcd:
      return r.u16();
    case 0xce:
      return r.u32();
    case 0xcf:
      return bigToJsonValue(r.u64());
    case 0xd0:
      return (r.u8() << 24) >> 24;
    case 0xd1:
      return r.i16();
    case 0xd2:
      return r.i32();
    case 0xd3:
      return bigToJsonValue(r.i64());
    case 0xd4:
      return mpExt(r, 1);
    case 0xd5:
      return mpExt(r, 2);
    case 0xd6:
      return mpExt(r, 4);
    case 0xd7:
      return mpExt(r, 8);
    case 0xd8:
      return mpExt(r, 16);
    case 0xd9:
      return utf8Decode(r.take(r.u8()));
    case 0xda:
      return utf8Decode(r.take(r.u16()));
    case 0xdb:
      return utf8Decode(r.take(r.u32()));
    case 0xdc:
      return mpArray(r, r.u16(), depth);
    case 0xdd:
      return mpArray(r, r.u32(), depth);
    case 0xde:
      return mpMap(r, r.u16(), depth);
    case 0xdf:
      return mpMap(r, r.u32(), depth);
  }
  return r.fail(`Unknown MessagePack type byte 0x${b.toString(16)}`, at);
}

function bigToJsonValue(v: bigint): number | bigint {
  const j = bigToJson(v);
  return typeof j === 'number' ? j : v;
}

function mpArray(r: ByteReader, n: number, depth: number): Decoded {
  checkCount(n, r);
  const out: Decoded[] = [];
  for (let i = 0; i < n; i++) out.push(mpValue(r, depth + 1));
  return out;
}

function mpMap(r: ByteReader, n: number, depth: number): Decoded {
  checkCount(n, r);
  const pairs: [Decoded, Decoded][] = [];
  for (let i = 0; i < n; i++) pairs.push([mpValue(r, depth + 1), mpValue(r, depth + 1)]);
  return buildMap(pairs);
}

function mpExt(r: ByteReader, size: number): Decoded {
  const type = (r.u8() << 24) >> 24;
  const data = r.take(size);
  if (type === -1) {
    // Timestamp extension: 32-bit seconds, 64-bit (30-bit ns + 34-bit s) or 96-bit.
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let seconds: number;
    let nanos = 0;
    if (size === 4) seconds = dv.getUint32(0);
    else if (size === 8) {
      const hi = dv.getUint32(0);
      nanos = hi >>> 2;
      seconds = (hi & 3) * 2 ** 32 + dv.getUint32(4);
    } else if (size === 12) {
      nanos = dv.getUint32(0);
      seconds = Number(dv.getBigInt64(4));
    } else return { $ext: type, data: data.slice() };
    return new Date(seconds * 1000 + Math.floor(nanos / 1e6));
  }
  return { $ext: type, data: data.slice() };
}

export function msgpackEncode(value: Decoded): Uint8Array {
  const w = new ByteWriter();
  mpWrite(w, value, 0);
  return w.result();
}

function mpWrite(w: ByteWriter, v: Decoded, depth: number) {
  if (depth > MAX_DEPTH) throw new Error('Nesting too deep');
  if (v === null || v === undefined) return w.byte(0xc0);
  if (typeof v === 'boolean') return w.byte(v ? 0xc3 : 0xc2);
  if (typeof v === 'number') {
    if (Number.isInteger(v) && Number.isSafeInteger(v)) return mpInt(w, BigInt(v));
    w.byte(0xcb);
    return w.float64(v);
  }
  if (typeof v === 'bigint') return mpInt(w, v);
  if (typeof v === 'string') {
    const b = utf8Encode(v);
    mpHead(w, b.length, b.length < 32 ? 0xa0 : -1, 0xd9, 0xda, 0xdb);
    return w.bytes(b);
  }
  if (v instanceof Uint8Array) {
    mpHead(w, v.length, -1, 0xc4, 0xc5, 0xc6);
    return w.bytes(v);
  }
  if (v instanceof Date) {
    // Timestamp 96: nanoseconds + signed seconds.
    const ms = v.getTime();
    const seconds = Math.floor(ms / 1000);
    w.byte(0xc7);
    w.byte(12);
    w.byte(0xff);
    w.uint((ms - seconds * 1000) * 1e6, 4);
    return w.bigint64(BigInt(seconds));
  }
  if (Array.isArray(v)) {
    mpHead(w, v.length, v.length < 16 ? 0x90 : -1, -1, 0xdc, 0xdd);
    for (const x of v) mpWrite(w, x, depth + 1);
    return;
  }
  const entries: [Decoded, Decoded][] = v instanceof Map ? [...v.entries()] : Object.entries(v);
  mpHead(w, entries.length, entries.length < 16 ? 0x80 : -1, -1, 0xde, 0xdf);
  for (const [k, x] of entries) {
    mpWrite(w, k, depth + 1);
    mpWrite(w, x, depth + 1);
  }
}

/** Length header: fix-type when `fix` >= 0, else the 8 / 16 / 32-bit form (-1 = not available). */
function mpHead(w: ByteWriter, len: number, fix: number, t8: number, t16: number, t32: number) {
  if (fix >= 0) {
    w.byte(fix | len);
  } else if (t8 >= 0 && len < 0x100) {
    w.byte(t8);
    w.byte(len);
  } else if (len < 0x10000) {
    w.byte(t16);
    w.uint(len, 2);
  } else {
    w.byte(t32);
    w.uint(len, 4);
  }
}

function mpInt(w: ByteWriter, n: bigint) {
  const N = (x: number) => BigInt(x);
  if (n >= N(0)) {
    if (n < N(128)) return w.byte(Number(n));
    if (n < N(0x100)) return (w.byte(0xcc), w.byte(Number(n)));
    if (n < N(0x10000)) return (w.byte(0xcd), w.uint(Number(n), 2));
    if (n < N(2) ** N(32)) return (w.byte(0xce), w.uint(Number(n), 4));
    if (n >= N(2) ** N(64)) throw new Error(`${n} does not fit in 64 bits`);
    w.byte(0xcf);
    const dv = new DataView(new ArrayBuffer(8));
    dv.setBigUint64(0, n);
    return w.bytes(new Uint8Array(dv.buffer));
  }
  if (n >= N(-32)) return w.byte(Number(n) & 0xff);
  if (n >= N(-128)) return (w.byte(0xd0), w.byte(Number(n) & 0xff));
  if (n >= N(-32768)) return (w.byte(0xd1), w.uint(Number(n) & 0xffff, 2));
  if (n >= -(N(2) ** N(31))) return (w.byte(0xd2), w.uint(Number(n) >>> 0, 4));
  if (n < -(N(2) ** N(63))) throw new Error(`${n} does not fit in 64 bits`);
  w.byte(0xd3);
  w.bigint64(n);
}

// ── CBOR (RFC 8949) ─────────────────────────────────────────────────────────

const BREAK = Symbol('break');

export function cborDecode(bytes: Uint8Array): Decoded {
  const r = new ByteReader(bytes);
  const v = cborValue(r, 0);
  if (v === BREAK) r.fail('Unexpected break');
  if (r.remaining) r.fail(`${r.remaining} extra byte(s) after the value`);
  return v as Decoded;
}

function cborLength(r: ByteReader, info: number): number | bigint | null {
  if (info < 24) return info;
  if (info === 24) return r.u8();
  if (info === 25) return r.u16();
  if (info === 26) return r.u32();
  if (info === 27) {
    const v = r.u64();
    return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v;
  }
  if (info === 31) return null; // indefinite
  return r.fail(`Reserved additional information ${info}`);
}

function halfToFloat(h: number): number {
  const exp = (h >> 10) & 0x1f;
  const mant = h & 0x3ff;
  const sign = h & 0x8000 ? -1 : 1;
  if (exp === 0) return sign * 2 ** -14 * (mant / 1024);
  if (exp === 31) return mant ? NaN : sign * Infinity;
  return sign * 2 ** (exp - 15) * (1 + mant / 1024);
}

function cborValue(r: ByteReader, depth: number): Decoded | typeof BREAK {
  if (depth > MAX_DEPTH) r.fail('Nesting too deep');
  const at = r.pos;
  const ib = r.u8();
  const major = ib >> 5;
  const info = ib & 31;
  if (major === 7) {
    switch (info) {
      case 20:
        return false;
      case 21:
        return true;
      case 22:
        return null;
      case 23:
        return undefined;
      case 24:
        return { $simple: r.u8() };
      case 25:
        return halfToFloat(r.u16());
      case 26:
        return r.f32();
      case 27:
        return r.f64();
      case 31:
        return BREAK;
    }
    if (info < 20) return { $simple: info };
    return r.fail(`Invalid simple value ${info}`, at);
  }
  const len = cborLength(r, info);
  const num = (l: number | bigint | null): number => {
    if (typeof l !== 'number') r.fail('Length too large', at);
    return l;
  };
  switch (major) {
    case 0:
      return len as number | bigint;
    case 1:
      return typeof len === 'bigint' || (len as number) >= Number.MAX_SAFE_INTEGER ? -BigInt(len as number | bigint) - BigInt(1) : -1 - (len as number);
    case 2:
    case 3: {
      let bytes: Uint8Array;
      if (len === null) {
        const w = new ByteWriter();
        for (;;) {
          if (r.peek() === 0xff) {
            r.u8();
            break;
          }
          const chunk = cborValue(r, depth + 1);
          if (major === 2 && !(chunk instanceof Uint8Array)) r.fail('Indefinite byte string chunk is not a byte string');
          w.bytes(major === 2 ? (chunk as Uint8Array) : utf8Encode(chunk as string));
        }
        bytes = w.result();
      } else {
        bytes = r.take(num(len)).slice();
      }
      return major === 2 ? bytes : utf8Decode(bytes);
    }
    case 4: {
      const out: Decoded[] = [];
      if (len === null) {
        for (;;) {
          const v = cborValue(r, depth + 1);
          if (v === BREAK) break;
          out.push(v);
        }
      } else {
        checkCount(num(len), r);
        for (let i = 0; i < num(len); i++) out.push(cborItem(r, depth));
      }
      return out;
    }
    case 5: {
      const pairs: [Decoded, Decoded][] = [];
      if (len === null) {
        for (;;) {
          const k = cborValue(r, depth + 1);
          if (k === BREAK) break;
          pairs.push([k, cborItem(r, depth)]);
        }
      } else {
        checkCount(num(len), r);
        for (let i = 0; i < num(len); i++) pairs.push([cborItem(r, depth), cborItem(r, depth)]);
      }
      return buildMap(pairs);
    }
    case 6: {
      const tag = typeof len === 'bigint' ? len : BigInt(num(len));
      const content = cborItem(r, depth);
      return cborTag(tag, content);
    }
  }
  return r.fail('Invalid CBOR', at);
}

function cborItem(r: ByteReader, depth: number): Decoded {
  const v = cborValue(r, depth + 1);
  if (v === BREAK) r.fail('Unexpected break');
  return v;
}

function bytesToBig(b: Uint8Array): bigint {
  return b.length ? BigInt('0x' + bytesToHex(b)) : BigInt(0);
}

function cborTag(tag: bigint, content: Decoded): Decoded {
  const t = Number(tag);
  if (t === 0 && typeof content === 'string') return new Date(content);
  if (t === 1 && (typeof content === 'number' || typeof content === 'bigint')) return new Date(Number(content) * 1000);
  if (t === 2 && content instanceof Uint8Array) return bytesToBig(content);
  if (t === 3 && content instanceof Uint8Array) return -bytesToBig(content) - BigInt(1);
  if (t === 55799) return content; // self-described CBOR
  return { $tag: bigToJson(tag), value: content };
}

export function cborEncode(value: Decoded): Uint8Array {
  const w = new ByteWriter();
  cborWrite(w, value, 0);
  return w.result();
}

function cborHead(w: ByteWriter, major: number, n: number | bigint) {
  const big = typeof n === 'bigint' ? n : BigInt(n);
  if (big < BigInt(24)) return w.byte((major << 5) | Number(big));
  if (big < BigInt(0x100)) return (w.byte((major << 5) | 24), w.byte(Number(big)));
  if (big < BigInt(0x10000)) return (w.byte((major << 5) | 25), w.uint(Number(big), 2));
  if (big < BigInt(2) ** BigInt(32)) return (w.byte((major << 5) | 26), w.uint(Number(big), 4));
  w.byte((major << 5) | 27);
  const dv = new DataView(new ArrayBuffer(8));
  dv.setBigUint64(0, big);
  w.bytes(new Uint8Array(dv.buffer));
}

function cborWrite(w: ByteWriter, v: Decoded, depth: number) {
  if (depth > MAX_DEPTH) throw new Error('Nesting too deep');
  if (v === null) return w.byte(0xf6);
  if (v === undefined) return w.byte(0xf7);
  if (typeof v === 'boolean') return w.byte(v ? 0xf5 : 0xf4);
  if (typeof v === 'number' && !Number.isSafeInteger(v)) {
    w.byte(0xfb);
    return w.float64(v);
  }
  if (typeof v === 'number' || typeof v === 'bigint') {
    const n = BigInt(v);
    const limit = BigInt(2) ** BigInt(64);
    if (n >= BigInt(0)) {
      if (n < limit) return cborHead(w, 0, n);
      const hex = n.toString(16);
      cborHead(w, 6, 2);
      return cborWrite(w, Uint8Array.from((hex.length % 2 ? '0' + hex : hex).match(/../g)!, (h) => parseInt(h, 16)), depth);
    }
    const m = -n - BigInt(1);
    if (m < limit) return cborHead(w, 1, m);
    const hex = m.toString(16);
    cborHead(w, 6, 3);
    return cborWrite(w, Uint8Array.from((hex.length % 2 ? '0' + hex : hex).match(/../g)!, (h) => parseInt(h, 16)), depth);
  }
  if (typeof v === 'string') {
    const b = utf8Encode(v);
    cborHead(w, 3, b.length);
    return w.bytes(b);
  }
  if (v instanceof Uint8Array) {
    cborHead(w, 2, v.length);
    return w.bytes(v);
  }
  if (v instanceof Date) {
    cborHead(w, 6, 0);
    return cborWrite(w, v.toISOString(), depth);
  }
  if (Array.isArray(v)) {
    cborHead(w, 4, v.length);
    for (const x of v) cborWrite(w, x, depth + 1);
    return;
  }
  const entries: [Decoded, Decoded][] = v instanceof Map ? [...v.entries()] : Object.entries(v);
  cborHead(w, 5, entries.length);
  for (const [k, x] of entries) {
    cborWrite(w, k, depth + 1);
    cborWrite(w, x, depth + 1);
  }
}

// ── BSON ────────────────────────────────────────────────────────────────────

export function bsonDecode(bytes: Uint8Array): Decoded {
  const r = new ByteReader(bytes);
  const doc = bsonDocument(r, false, 0);
  if (r.remaining) r.fail(`${r.remaining} extra byte(s) after the document`);
  return doc;
}

function cstring(r: ByteReader): string {
  const start = r.pos;
  const end = r.bytes.indexOf(0, start);
  if (end < 0) r.fail('Unterminated C string', start);
  r.pos = end + 1;
  return utf8Decode(r.bytes.subarray(start, end));
}

function bsonString(r: ByteReader): string {
  const len = r.i32(true);
  if (len < 1) r.fail('Invalid string length');
  const b = r.take(len);
  if (b[len - 1] !== 0) r.fail('String is not null-terminated');
  return utf8Decode(b.subarray(0, len - 1));
}

function bsonDocument(r: ByteReader, isArray: boolean, depth: number): Decoded {
  if (depth > MAX_DEPTH) r.fail('Nesting too deep');
  const start = r.pos;
  const size = r.i32(true);
  if (size < 5 || start + size > r.bytes.length) r.fail(`Invalid document size ${size}`, start);
  const end = start + size;
  const obj: { [key: string]: Decoded } = {};
  const arr: Decoded[] = [];
  for (;;) {
    const type = r.u8();
    if (type === 0) break;
    const name = cstring(r);
    const value = bsonElement(r, type, depth);
    if (isArray) arr.push(value);
    else obj[name] = value;
  }
  if (r.pos !== end) r.fail(`Document size says ${size} bytes but ${r.pos - start} were read`, start);
  return isArray ? arr : obj;
}

function bsonElement(r: ByteReader, type: number, depth: number): Decoded {
  const at = r.pos - 1;
  switch (type) {
    case 0x01:
      return r.f64(true);
    case 0x02:
      return bsonString(r);
    case 0x03:
      return bsonDocument(r, false, depth + 1);
    case 0x04:
      return bsonDocument(r, true, depth + 1);
    case 0x05: {
      const len = r.i32(true);
      const sub = r.u8();
      const data = r.take(len).slice();
      if (sub === 0) return data;
      if (sub === 4 && len === 16) {
        const h = bytesToHex(data);
        return { $uuid: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` };
      }
      return { $binary: { base64: bytesToBase64(data), subType: sub.toString(16).padStart(2, '0') } };
    }
    case 0x06:
      return { $undefined: true };
    case 0x07:
      return { $oid: bytesToHex(r.take(12)) };
    case 0x08:
      return r.u8() !== 0;
    case 0x09: {
      const ms = r.i64(true);
      const d = new Date(Number(ms));
      return Number.isNaN(d.getTime()) ? { $date: { $numberLong: ms.toString() } } : d;
    }
    case 0x0a:
      return null;
    case 0x0b:
      return { $regularExpression: { pattern: cstring(r), options: cstring(r) } };
    case 0x0c:
      return { $dbPointer: { $ref: bsonString(r), $id: { $oid: bytesToHex(r.take(12)) } } };
    case 0x0d:
      return { $code: bsonString(r) };
    case 0x0e:
      return { $symbol: bsonString(r) };
    case 0x0f: {
      r.i32(true);
      return { $code: bsonString(r), $scope: bsonDocument(r, false, depth + 1) };
    }
    case 0x10:
      return r.i32(true);
    case 0x11: {
      const i = r.u32(true);
      const t = r.u32(true);
      return { $timestamp: { t, i } };
    }
    case 0x12: {
      const v = r.i64(true);
      return Number.isSafeInteger(Number(v)) && BigInt(Number(v)) === v ? Number(v) : { $numberLong: v.toString() };
    }
    case 0x13:
      return { $numberDecimal: decimal128ToString(r.take(16)) };
    case 0xff:
      return { $minKey: 1 };
    case 0x7f:
      return { $maxKey: 1 };
  }
  return r.fail(`Unknown BSON element type 0x${type.toString(16)}`, at);
}

/** IEEE 754-2008 decimal128 (BID encoding, little-endian) → string. */
export function decimal128ToString(b: Uint8Array): string {
  let v = BigInt(0);
  for (let i = 15; i >= 0; i--) v = (v << BigInt(8)) | BigInt(b[i]);
  const negative = (v >> BigInt(127)) & BigInt(1);
  const comb = Number((v >> BigInt(122)) & BigInt(0x1f));
  if (comb === 0x1e) return negative ? '-Infinity' : 'Infinity';
  if (comb === 0x1f) return 'NaN';
  let exponent: number;
  let coefficient: bigint;
  if ((comb >> 3) === 3) {
    // Coefficient would exceed 34 digits: non-canonical, treated as zero.
    exponent = Number((v >> BigInt(111)) & BigInt(0x3fff));
    coefficient = BigInt(0);
  } else {
    exponent = Number((v >> BigInt(113)) & BigInt(0x3fff));
    coefficient = v & ((BigInt(1) << BigInt(113)) - BigInt(1));
  }
  if (coefficient >= BigInt(10) ** BigInt(34)) coefficient = BigInt(0);
  exponent -= 6176;
  let digits = coefficient.toString();
  let out: string;
  const adjusted = exponent + digits.length - 1;
  if (exponent <= 0 && adjusted >= -6) {
    if (exponent === 0) out = digits;
    else {
      const point = digits.length + exponent;
      if (point > 0) out = digits.slice(0, point) + '.' + digits.slice(point);
      else out = '0.' + '0'.repeat(-point) + digits;
    }
  } else {
    if (digits.length > 1) digits = digits[0] + '.' + digits.slice(1);
    out = `${digits}E${adjusted >= 0 ? '+' : ''}${adjusted}`;
  }
  return (negative ? '-' : '') + out;
}

export function bsonEncode(value: Decoded): Uint8Array {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array || value instanceof Date || value instanceof Map) {
    throw new Error('BSON needs a JSON object at the top level');
  }
  const w = new ByteWriter();
  bsonWriteDoc(w, value as { [key: string]: Decoded }, false, 0);
  return w.result();
}

function bsonWriteDoc(w: ByteWriter, obj: { [key: string]: Decoded } | Decoded[], isArray: boolean, depth: number) {
  if (depth > MAX_DEPTH) throw new Error('Nesting too deep');
  const inner = new ByteWriter();
  const entries: [string, Decoded][] = isArray ? (obj as Decoded[]).map((v, i) => [String(i), v]) : Object.entries(obj);
  for (const [k, v] of entries) bsonWriteElement(inner, k, v, depth);
  const body = inner.result();
  w.uint(body.length + 5, 4, true);
  w.bytes(body);
  w.byte(0);
}

function bsonWriteElement(w: ByteWriter, name: string, v: Decoded, depth: number) {
  const head = (type: number) => {
    w.byte(type);
    w.bytes(utf8Encode(name));
    w.byte(0);
  };
  const str = (s: string) => {
    const b = utf8Encode(s);
    w.uint(b.length + 1, 4, true);
    w.bytes(b);
    w.byte(0);
  };
  const int64 = (n: bigint) => {
    head(0x12);
    w.bigint64(n, true);
  };
  if (v === null || v === undefined) return head(0x0a);
  if (typeof v === 'boolean') return (head(0x08), w.byte(v ? 1 : 0));
  if (typeof v === 'number') {
    if (Number.isInteger(v) && v >= -(2 ** 31) && v < 2 ** 31) return (head(0x10), w.uint(v >>> 0, 4, true));
    if (Number.isSafeInteger(v)) return int64(BigInt(v));
    head(0x01);
    return w.float64(v, true);
  }
  if (typeof v === 'bigint') return int64(v);
  if (typeof v === 'string') return (head(0x02), str(v));
  if (v instanceof Uint8Array) {
    head(0x05);
    w.uint(v.length, 4, true);
    w.byte(0);
    return w.bytes(v);
  }
  if (v instanceof Date) {
    head(0x09);
    return w.bigint64(BigInt(v.getTime()), true);
  }
  if (Array.isArray(v)) return (head(0x04), bsonWriteDoc(w, v, true, depth + 1));
  if (v instanceof Map) throw new Error('BSON keys must be strings');
  const keys = Object.keys(v);
  if (keys.length === 1) {
    const x = v[keys[0]];
    if (keys[0] === '$oid' && typeof x === 'string' && /^[0-9a-f]{24}$/i.test(x)) {
      head(0x07);
      return w.bytes(Uint8Array.from(x.match(/../g)!, (h) => parseInt(h, 16)));
    }
    if (keys[0] === '$numberLong' && typeof x === 'string' && /^-?\d+$/.test(x)) return int64(BigInt(x));
    if (keys[0] === '$numberInt' && typeof x === 'string' && /^-?\d+$/.test(x)) return (head(0x10), w.uint(Number(x) >>> 0, 4, true));
    if (keys[0] === '$numberDouble' && typeof x === 'string') return (head(0x01), w.float64(Number(x), true));
    if (keys[0] === '$numberDecimal') throw new Error('Encoding $numberDecimal is not supported yet');
  }
  return (head(0x03), bsonWriteDoc(w, v as { [key: string]: Decoded }, false, depth + 1));
}

// ── Protocol Buffers (no schema) ────────────────────────────────────────────

export interface ProtobufOptions {
  /** Strip a gRPC / gRPC-web 5-byte message prefix when present. */
  grpcFrame?: boolean;
}

/** Decodes protobuf wire format into {fieldNumber: value}. Repeated fields become arrays. */
export function protobufDecode(bytes: Uint8Array, opts: ProtobufOptions = {}): { message: Decoded; grpc: boolean } {
  let body = bytes;
  let grpc = false;
  if (opts.grpcFrame !== false && bytes.length >= 5 && (bytes[0] === 0 || bytes[0] === 1)) {
    const len = new DataView(bytes.buffer, bytes.byteOffset + 1, 4).getUint32(0);
    if (len === bytes.length - 5) {
      if (bytes[0] === 1) throw new Error('gRPC message is compressed (flag 1); decompress it first');
      body = bytes.subarray(5);
      grpc = true;
    }
  }
  const msg = pbMessage(body, 0, true);
  if (!msg) throw new Error('Not a valid protobuf message');
  return { message: msg, grpc };
}

function pbMessage(bytes: Uint8Array, depth: number, strict: boolean): { [key: string]: Decoded } | null {
  if (depth > 64) return null;
  const r = new ByteReader(bytes);
  const out: { [key: string]: Decoded } = {};
  // Arrays created here for repeated fields (as opposed to values that are arrays).
  const repeated = new WeakSet<Decoded[]>();
  const add = (k: number, v: Decoded) => {
    const key = String(k);
    if (!(key in out)) {
      out[key] = v;
      return;
    }
    const prev = out[key];
    if (Array.isArray(prev) && repeated.has(prev)) prev.push(v);
    else {
      const arr = [prev, v];
      repeated.add(arr);
      out[key] = arr;
    }
  };
  try {
    while (r.remaining > 0) {
      const tag = r.varint();
      const field = Number(tag >> BigInt(3));
      const wire = Number(tag & BigInt(7));
      if (field < 1 || field > 536870911) throw new Error(`Invalid field number ${field}`);
      switch (wire) {
        case 0:
          add(field, pbVarint(r.varint()));
          break;
        case 1: {
          const raw = r.take(8);
          const dv = new DataView(raw.buffer, raw.byteOffset, 8);
          const u = dv.getBigUint64(0, true);
          add(field, { fixed64: bigToJson(u), double: dv.getFloat64(0, true) } as Decoded);
          break;
        }
        case 2: {
          const len = r.varintNumber();
          const data = r.take(len);
          add(field, pbBytes(data, depth));
          break;
        }
        case 5: {
          const raw = r.take(4);
          const dv = new DataView(raw.buffer, raw.byteOffset, 4);
          add(field, { fixed32: dv.getUint32(0, true), float: dv.getFloat32(0, true) });
          break;
        }
        case 3: {
          // Deprecated group: parse until the matching end-group tag.
          const start = r.pos;
          let end = -1;
          let nest = 1;
          while (r.remaining > 0) {
            const before = r.pos;
            const t = r.varint();
            const w = Number(t & BigInt(7));
            if (w === 3) nest++;
            else if (w === 4 && --nest === 0) {
              end = before;
              break;
            } else if (w === 0) r.varint();
            else if (w === 1) r.take(8);
            else if (w === 5) r.take(4);
            else if (w === 2) r.take(r.varintNumber());
            else throw new Error('Invalid wire type in group');
          }
          if (end < 0) throw new Error('Unterminated group');
          add(field, pbMessage(bytes.subarray(start, end), depth + 1, true) ?? {});
          break;
        }
        default:
          throw new Error(`Invalid wire type ${wire}`);
      }
    }
  } catch (err) {
    if (strict && depth === 0) throw err;
    return null;
  }
  return out;
}

function pbVarint(v: bigint): Decoded {
  // Show negative int64 interpretation for values with the top bit set.
  if (v >= BigInt(2) ** BigInt(63)) {
    return { uint64: v.toString(), int64: (v - BigInt(2) ** BigInt(64)).toString() };
  }
  return bigToJson(v);
}

/** Length-delimited: nested message, text, or raw bytes. */
function pbBytes(data: Uint8Array, depth: number): Decoded {
  if (data.length === 0) return '';
  let text: string | null = null;
  try {
    text = utf8Decode(data, true);
  } catch {
    text = null;
  }
  const printable = text !== null && /^[^\x00-\x08\x0e-\x1f]*$/.test(text);
  const nested = pbMessage(data, depth + 1, false);
  // Prefer text when it is clearly text: a message parse of letters is rarely meaningful.
  if (printable && (!nested || /^[\x20-\x7e\s -￿]+$/.test(text!) && looksWordy(text!))) return text;
  if (nested && Object.keys(nested).length) return nested;
  if (printable) return text;
  return data.slice();
}

function looksWordy(s: string): boolean {
  const letters = (s.match(/[\p{L}\p{N} _.,:/@-]/gu) ?? []).length;
  return letters / s.length > 0.8;
}
