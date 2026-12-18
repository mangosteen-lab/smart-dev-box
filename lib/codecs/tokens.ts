/**
 * Tokens and blobs found in web apps: Google Authenticator export links,
 * Flask / Django / Rails / cookie-session cookies, ASP.NET ViewState.
 * Signatures are shown but never verified (that needs the server's secret).
 */
import { ByteReader, ByteWriter, base64ToBytes, bytesToBase64, bytesToHex, latin1Decode, looksLikeText, utf8Decode, utf8Encode } from './bytes';
import { decompress } from './compress';
import type { Decoded } from './json-io';

// ── Base32 (RFC 4648, for OTP secrets) ──────────────────────────────────────

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const b of bytes) {
    buffer = (buffer << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(buffer << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Uint8Array {
  const s = input.toUpperCase().replace(/[\s=-]/g, '');
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < s.length; i++) {
    const v = B32.indexOf(s[i]);
    if (v < 0) throw new Error(`Invalid Base32 character "${s[i]}" in the secret`);
    buffer = ((buffer << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((buffer >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

// ── Google Authenticator export (otpauth-migration://) ──────────────────────

const ALGORITHMS = ['', 'SHA1', 'SHA256', 'SHA512', 'MD5'];
const DIGITS = [0, 6, 8];
const TYPES = ['', 'hotp', 'totp'];

export interface OtpAccount {
  type: 'totp' | 'hotp';
  name: string;
  issuer: string;
  secret: string;
  algorithm: string;
  digits: number;
  counter?: number;
  uri: string;
}

export interface MigrationPayload {
  accounts: OtpAccount[];
  version?: number;
  batchSize?: number;
  batchIndex?: number;
  batchId?: number;
}

function readFields(bytes: Uint8Array, onField: (field: number, wire: number, r: ByteReader) => void) {
  const r = new ByteReader(bytes);
  while (r.remaining > 0) {
    const tag = r.varintNumber();
    const field = tag >>> 3;
    const wire = tag & 7;
    const before = r.pos;
    onField(field, wire, r);
    if (r.pos === before) {
      // Unknown field: skip it.
      if (wire === 0) r.varint();
      else if (wire === 1) r.take(8);
      else if (wire === 2) r.take(r.varintNumber());
      else if (wire === 5) r.take(4);
      else r.fail(`Invalid wire type ${wire}`);
    }
  }
}

function otpUri(a: Omit<OtpAccount, 'uri'>): string {
  const label = a.issuer && !a.name.startsWith(`${a.issuer}:`) ? `${a.issuer}:${a.name}` : a.name;
  const params = new URLSearchParams({ secret: a.secret });
  if (a.issuer) params.set('issuer', a.issuer);
  if (a.algorithm !== 'SHA1') params.set('algorithm', a.algorithm);
  if (a.digits !== 6) params.set('digits', String(a.digits));
  if (a.type === 'hotp') params.set('counter', String(a.counter ?? 0));
  return `otpauth://${a.type}/${encodeURIComponent(label).replace(/%3A/gi, ':')}?${params.toString()}`;
}

/** Decodes the `data` of an otpauth-migration://offline?data=… link (or the bare Base64). */
export function decodeOtpMigration(input: string): MigrationPayload {
  const t = input.trim();
  const m = /[?&]data=([^&\s]+)/.exec(t);
  let data = m ? m[1] : t;
  data = decodeURIComponent(data);
  const bytes = base64ToBytes(data.replace(/ /g, '+'));
  const out: MigrationPayload = { accounts: [] };
  readFields(bytes, (field, wire, r) => {
    if (field === 1 && wire === 2) {
      const sub = r.take(r.varintNumber());
      let secret = new Uint8Array();
      let name = '';
      let issuer = '';
      let algorithm = 1;
      let digits = 1;
      let type = 2;
      let counter = 0;
      readFields(sub, (f, w, rr) => {
        if (w === 2 && f >= 1 && f <= 3) {
          const v = rr.take(rr.varintNumber());
          if (f === 1) secret = v.slice();
          else if (f === 2) name = utf8Decode(v);
          else issuer = utf8Decode(v);
        } else if (w === 0 && f >= 4 && f <= 7) {
          const v = rr.varintNumber();
          if (f === 4) algorithm = v;
          else if (f === 5) digits = v;
          else if (f === 6) type = v;
          else counter = v;
        }
      });
      const acct = {
        type: (TYPES[type] || 'totp') as 'totp' | 'hotp',
        name,
        issuer,
        secret: base32Encode(secret),
        algorithm: ALGORITHMS[algorithm] || 'SHA1',
        digits: DIGITS[digits] || 6,
        ...(TYPES[type] === 'hotp' ? { counter } : {}),
      };
      out.accounts.push({ ...acct, uri: otpUri(acct) });
    } else if (wire === 0 && field >= 2 && field <= 5) {
      const v = r.varintNumber();
      if (field === 2) out.version = v;
      else if (field === 3) out.batchSize = v;
      else if (field === 4) out.batchIndex = v;
      else out.batchId = v;
    }
  });
  if (!out.accounts.length) throw new Error('No accounts found in the export data');
  return out;
}

function pbVarint(w: ByteWriter, n: number) {
  let v = n;
  while (v > 0x7f) {
    w.byte((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  w.byte(v);
}

function pbBytesField(w: ByteWriter, field: number, b: Uint8Array) {
  pbVarint(w, (field << 3) | 2);
  pbVarint(w, b.length);
  w.bytes(b);
}

/** Builds an otpauth-migration link from otpauth:// URIs, one per line. */
export function encodeOtpMigration(input: string): string {
  const uris = input.split(/\s+/).filter(Boolean);
  if (!uris.length) throw new Error('Enter one otpauth:// URI per line');
  const w = new ByteWriter();
  for (const uri of uris) {
    const m = /^otpauth:\/\/(totp|hotp)\/([^?]*)\?(.*)$/i.exec(uri);
    if (!m) throw new Error(`Not an otpauth:// URI: ${uri.slice(0, 60)}`);
    const params = new URLSearchParams(m[3]);
    const secret = params.get('secret');
    if (!secret) throw new Error(`Missing secret in ${uri.slice(0, 60)}`);
    const label = decodeURIComponent(m[2]);
    const issuer = params.get('issuer') ?? (label.includes(':') ? label.split(':')[0] : '');
    const algo = ALGORITHMS.indexOf((params.get('algorithm') ?? 'SHA1').toUpperCase());
    const digits = params.get('digits') === '8' ? 2 : 1;
    const sub = new ByteWriter();
    pbBytesField(sub, 1, base32Decode(secret));
    pbBytesField(sub, 2, utf8Encode(label));
    if (issuer) pbBytesField(sub, 3, utf8Encode(issuer));
    pbVarint(sub, 4 << 3);
    pbVarint(sub, algo > 0 ? algo : 1);
    pbVarint(sub, 5 << 3);
    pbVarint(sub, digits);
    pbVarint(sub, 6 << 3);
    pbVarint(sub, m[1].toLowerCase() === 'hotp' ? 1 : 2);
    if (m[1].toLowerCase() === 'hotp') {
      pbVarint(sub, 7 << 3);
      pbVarint(sub, Number(params.get('counter') ?? 0));
    }
    pbBytesField(w, 1, sub.result());
  }
  for (const [field, v] of [[2, 1], [3, 1], [4, 0]] as const) {
    pbVarint(w, field << 3);
    pbVarint(w, v);
  }
  return `otpauth-migration://offline?data=${encodeURIComponent(bytesToBase64(w.result()))}`;
}

// ── Session cookies ─────────────────────────────────────────────────────────

export interface CookieDecoded {
  framework: string;
  payload: Decoded;
  signed?: string;
  issuedAt?: string;
  expiresAt?: string;
  notes: string[];
}

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

function base62(s: string): number {
  let n = 0;
  for (const c of s) {
    const v = B62.indexOf(c);
    if (v < 0) return NaN;
    n = n * 62 + v;
  }
  return n;
}

/** Undoes Flask's tagged JSON ({" t": [...]}, {" b": "..."}, ...). */
function flaskUntag(v: Decoded): Decoded {
  if (Array.isArray(v)) return v.map(flaskUntag);
  if (v && typeof v === 'object' && !(v instanceof Uint8Array) && !(v instanceof Date) && !(v instanceof Map)) {
    const keys = Object.keys(v);
    if (keys.length === 1 && keys[0].startsWith(' ')) {
      const x = v[keys[0]];
      switch (keys[0]) {
        case ' t':
          return flaskUntag(x);
        case ' b':
          return typeof x === 'string' ? displayOrBinary(base64ToBytes(x)) : x;
        case ' u':
        case ' m':
        case ' d':
          return x;
        case ' di':
          return flaskUntag(x);
      }
    }
    return Object.fromEntries(keys.map((k) => [k, flaskUntag(v[k])]));
  }
  return v;
}

function displayOrBinary(b: Uint8Array): Decoded {
  return looksLikeText(b) ? utf8Decode(b) : b;
}

async function itsdangerousPayload(segment: string): Promise<{ bytes: Uint8Array; compressed: boolean }> {
  const compressed = segment.startsWith('.');
  const raw = base64ToBytes(compressed ? segment.slice(1) : segment);
  return { bytes: compressed ? await decompress(raw, 'deflate') : raw, compressed };
}

function parseJsonText(text: string): Decoded {
  return JSON.parse(text) as Decoded;
}

/**
 * Decodes Flask (itsdangerous), Django signed cookies, Rails cookies
 * (signed JSON / Marshal; encrypted ones cannot be read without the key) and
 * express cookie-session (Base64 JSON).
 */
export async function decodeSessionCookie(input: string): Promise<CookieDecoded> {
  let t = input.trim().replace(/^[\w.-]+=/, (m) => (/^(session|_session|sessionid|express:sess|_\w+_session)=/i.test(m) ? '' : m));
  t = t.replace(/;[\s\S]*$/, '');
  if (/%[0-9a-f]{2}/i.test(t)) t = decodeURIComponent(t);
  const notes: string[] = [];

  // Rails: <data>--<hex digest>  (signed)  or  <data>--<iv>--<tag> (encrypted, 5.2+)
  const rails = /^([A-Za-z0-9+/=]+)--([A-Za-z0-9+/=]+)(?:--([A-Za-z0-9+/=]+))?$/.exec(t);
  if (rails) {
    if (rails[3]) {
      return {
        framework: 'Rails (encrypted cookie)',
        payload: null,
        notes: ['This is an AES-GCM encrypted Rails cookie: it cannot be read without secret_key_base. Signed cookies (one "--") can be decoded.'],
      };
    }
    const bytes = base64ToBytes(rails[1]);
    let payload: Decoded;
    if (bytes[0] === 4 && bytes[1] === 8) {
      payload = rubyMarshalLoad(bytes);
      notes.push('Payload is Ruby Marshal data, shown as JSON. It was parsed, not loaded: no Ruby objects were created.');
    } else {
      payload = parseJsonText(utf8Decode(bytes));
      const rp = payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as { _rails?: { message?: string; exp?: string; pur?: string } })._rails : undefined;
      if (rp && typeof rp.message === 'string') {
        const inner = base64ToBytes(rp.message);
        payload = inner[0] === 4 && inner[1] === 8 ? rubyMarshalLoad(inner) : parseJsonText(utf8Decode(inner));
        if (rp.pur) notes.push(`Purpose: ${rp.pur}`);
        return { framework: 'Rails (signed cookie)', payload, signed: rails[2], expiresAt: rp.exp, notes };
      }
    }
    return { framework: 'Rails (signed cookie)', payload, signed: rails[2], notes };
  }

  // Flask / itsdangerous: [.]payload.timestamp.signature  — Django uses ":" instead of ".".
  const flask = /^(\.?[A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{4,8})\.([A-Za-z0-9_-]{20,})$/.exec(t);
  const django = /^(\.?[A-Za-z0-9_-]+):([A-Za-z0-9]{4,8}):([A-Za-z0-9_-]{20,})$/.exec(t);
  const its = flask ?? django;
  if (its) {
    const { bytes, compressed } = await itsdangerousPayload(its[1]);
    const ts = flask ? bytesToNumber(base64ToBytes(its[2])) : base62(its[2]);
    // itsdangerous < 1.0 counted from 2011-01-01.
    const epochTs = flask && ts < 1e9 ? ts + 1293840000 : ts;
    const issuedAt = Number.isFinite(epochTs) && epochTs > 1e9 && epochTs < 1e10 ? new Date(epochTs * 1000).toISOString() : undefined;
    if (compressed) notes.push('Payload was zlib-compressed (leading ".").');
    notes.push('The signature is shown but not verified: that needs the SECRET_KEY.');
    let payload: Decoded;
    try {
      payload = flaskUntag(parseJsonText(utf8Decode(bytes)));
    } catch {
      payload = displayOrBinary(bytes);
    }
    return { framework: flask ? 'Flask (itsdangerous)' : 'Django (signed cookie)', payload, signed: its[3], issuedAt, notes };
  }

  // JWT-looking cookies are better served by the JWT decoder.
  if (/^eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(t)) {
    throw new Error('This looks like a JWT: use the JWT Decoder');
  }

  // express cookie-session / generic: Base64 JSON.
  const bytes = base64ToBytes(t);
  if (bytes[0] === 4 && bytes[1] === 8) {
    return { framework: 'Ruby Marshal (unsigned)', payload: rubyMarshalLoad(bytes), notes: ['Parsed, not loaded: no Ruby objects were created.'] };
  }
  const text = utf8Decode(bytes);
  try {
    return { framework: 'cookie-session (Base64 JSON)', payload: parseJsonText(text), notes: ['The signature lives in a separate ".sig" cookie.'] };
  } catch {
    throw new Error('Not a recognised session cookie (Flask, Django, Rails, cookie-session)');
  }
}

function bytesToNumber(b: Uint8Array): number {
  let n = 0;
  for (const x of b) n = n * 256 + x;
  return n;
}

// ── Ruby Marshal (parse only) ───────────────────────────────────────────────

export function rubyMarshalLoad(bytes: Uint8Array): Decoded {
  const r = new ByteReader(bytes);
  if (r.u8() !== 4 || r.u8() !== 8) throw new Error('Not Ruby Marshal 4.8 data');
  const symbols: string[] = [];
  const objects: Decoded[] = [];
  const long = (): number => {
    const c = (r.u8() << 24) >> 24;
    if (c === 0) return 0;
    if (c >= 5) return c - 5;
    if (c <= -5) return c + 5;
    let n = 0;
    if (c > 0) {
      for (let i = 0; i < c; i++) n |= r.u8() << (8 * i);
      return n >>> 0;
    }
    n = -1;
    for (let i = 0; i < -c; i++) {
      n &= ~(0xff << (8 * i));
      n |= r.u8() << (8 * i);
    }
    return n;
  };
  const bytesOf = () => r.take(long());
  const sym = (): string => {
    const t = r.u8();
    if (t === 0x3a) {
      const s = utf8Decode(bytesOf());
      symbols.push(s);
      return s;
    }
    if (t === 0x3b) return symbols[long()] ?? '?';
    if (t === 0x49) {
      // Symbol with encoding ivars.
      const s = sym();
      const n = long();
      for (let i = 0; i < n; i++) {
        sym();
        value(1);
      }
      return s;
    }
    return r.fail(`Expected a symbol, found 0x${t.toString(16)}`);
  };
  const keep = <T extends Decoded>(v: T): T => {
    objects.push(v);
    return v;
  };
  const value = (depth: number): Decoded => {
    if (depth > 256) r.fail('Nesting too deep');
    const at = r.pos;
    const t = r.u8();
    switch (t) {
      case 0x30:
        return null;
      case 0x54:
        return true;
      case 0x46:
        return false;
      case 0x69:
        return long();
      case 0x3a:
      case 0x3b:
        r.pos--;
        return ':' + sym();
      case 0x22:
        return keep(utf8Decode(bytesOf()));
      case 0x66: {
        const s = latin1Decode(bytesOf());
        return keep(s === 'inf' ? Infinity : s === '-inf' ? -Infinity : s === 'nan' ? NaN : Number(s));
      }
      case 0x6c: {
        const sign = r.u8();
        const words = long();
        const b = r.take(words * 2);
        let v = BigInt(0);
        for (let i = b.length - 1; i >= 0; i--) v = (v << BigInt(8)) | BigInt(b[i]);
        return keep(sign === 0x2d ? -v : v);
      }
      case 0x5b: {
        const arr: Decoded[] = keep([]);
        const n = long();
        for (let i = 0; i < n; i++) arr.push(value(depth + 1));
        return arr;
      }
      case 0x7b:
      case 0x7d: {
        const obj: { [k: string]: Decoded } = keep({});
        const n = long();
        for (let i = 0; i < n; i++) {
          const k = value(depth + 1);
          obj[typeof k === 'string' ? k : JSON.stringify(k)] = value(depth + 1);
        }
        if (t === 0x7d) obj.__default = value(depth + 1);
        return obj;
      }
      case 0x49: {
        const v = value(depth + 1);
        const n = long();
        for (let i = 0; i < n; i++) {
          sym();
          value(depth + 1);
        }
        return v;
      }
      case 0x40:
        return objects[long()] ?? { __link: true };
      case 0x6f: {
        const obj: { [k: string]: Decoded } = keep({ __class: sym() });
        const n = long();
        for (let i = 0; i < n; i++) obj[sym().replace(/^@/, '')] = value(depth + 1);
        return obj;
      }
      case 0x53: {
        const obj: { [k: string]: Decoded } = keep({ __struct: sym() });
        const n = long();
        for (let i = 0; i < n; i++) obj[sym()] = value(depth + 1);
        return obj;
      }
      case 0x75:
        return keep({ __class: sym(), __dump: bytesToBase64(bytesOf()) });
      case 0x55:
        return keep({ __class: sym(), __marshal: value(depth + 1) });
      case 0x63:
        return keep({ __classRef: utf8Decode(bytesOf()) });
      case 0x6d:
        return keep({ __moduleRef: utf8Decode(bytesOf()) });
      case 0x2f: {
        const src = utf8Decode(bytesOf());
        r.u8();
        return keep({ __regexp: src });
      }
      case 0x65: {
        const mod = sym();
        const v = value(depth + 1);
        return v && typeof v === 'object' && !Array.isArray(v) ? { __extends: mod, ...(v as object) } as Decoded : v;
      }
      case 0x43: {
        const cls = sym();
        return { __class: cls, value: value(depth + 1) };
      }
    }
    return r.fail(`Unsupported Marshal type 0x${t.toString(16)}`, at);
  };
  return value(0);
}

// ── ASP.NET ViewState (ObjectStateFormatter) ────────────────────────────────

export interface ViewStateDecoded {
  value: Decoded;
  mac?: string;
  macAlgorithmGuess?: string;
  notes: string[];
}

export function decodeViewState(input: string): ViewStateDecoded {
  let t = input.trim();
  const m = /__VIEWSTATE(?:"\s+value="|=)([^"&\s]+)/.exec(t);
  if (m) t = m[1];
  if (/%[0-9a-f]{2}/i.test(t)) t = decodeURIComponent(t);
  const bytes = base64ToBytes(t);
  if (bytes[0] !== 0xff || bytes[1] !== 0x01) {
    if (latin1Decode(bytes.subarray(0, 2)) === 't<') throw new Error('This is a .NET 1.x LosFormatter ViewState, which is not supported');
    throw new Error('Not an ASP.NET ViewState: it must start with FF 01 ("/w" in Base64). It may be encrypted.');
  }
  const p = new ViewStateParser(bytes.subarray(2));
  const value = p.value(0);
  const rest = bytes.subarray(2 + p.r.pos);
  const notes: string[] = [];
  const out: ViewStateDecoded = { value, notes };
  if (rest.length) {
    out.mac = bytesToHex(rest);
    out.macAlgorithmGuess = ({ 20: 'HMAC-SHA1', 32: 'HMAC-SHA256', 48: 'HMAC-SHA384', 64: 'HMAC-SHA512', 16: 'MD5' } as Record<number, string>)[rest.length];
    notes.push(`The last ${rest.length} bytes are the MAC (not verified).`);
  } else {
    notes.push('No MAC found: EnableViewStateMac appears to be off, which allows tampering.');
  }
  if (p.binarySerialized) notes.push('Contains BinaryFormatter data: deserializing untrusted ViewState is a known remote-code-execution risk.');
  return out;
}

class ViewStateParser {
  r: ByteReader;
  binarySerialized = false;
  private strings: string[] = [];
  private types: string[] = [];

  constructor(bytes: Uint8Array) {
    this.r = new ByteReader(bytes);
  }

  private enc(): number {
    let n = 0;
    let shift = 0;
    for (;;) {
      const b = this.r.u8();
      n |= (b & 0x7f) << shift;
      if (!(b & 0x80)) return n >>> 0;
      shift += 7;
      if (shift > 28) this.r.fail('Invalid 7-bit encoded integer');
    }
  }

  private str(): string {
    return utf8Decode(this.r.take(this.enc()));
  }

  private type(): string {
    const t = this.r.u8();
    if (t === 41 || t === 42) {
      const name = this.str();
      this.types.push(name);
      return name;
    }
    if (t === 43) return this.types[this.enc()] ?? '?';
    return this.r.fail(`Expected a type reference, found token ${t}`);
  }

  value(depth: number): Decoded {
    if (depth > 512) this.r.fail('Nesting too deep');
    const at = this.r.pos;
    const t = this.r.u8();
    switch (t) {
      case 1:
        return this.r.i16(true);
      case 2:
        return this.enc() | 0;
      case 3:
        return this.r.u8();
      case 4:
        return String.fromCharCode(this.r.u8());
      case 5:
        return this.str();
      case 6: {
        const ticks = this.r.i64(true) & ((BigInt(1) << BigInt(62)) - BigInt(1));
        const ms = Number(ticks / BigInt(10000)) - 62135596800000;
        return new Date(ms);
      }
      case 7:
        return this.r.f64(true);
      case 8:
        return this.r.f32(true);
      case 9:
        return { $color: '#' + (this.r.u32(true) >>> 0).toString(16).padStart(8, '0') };
      case 10:
        return { $knownColor: this.enc() };
      case 11:
        return { $enum: this.type(), value: this.enc() };
      case 12:
        return { $color: 'Empty' };
      case 15:
        return { $pair: [this.value(depth + 1), this.value(depth + 1)] };
      case 16:
        return { $triplet: [this.value(depth + 1), this.value(depth + 1), this.value(depth + 1)] };
      case 20: {
        const type = this.type();
        const n = this.enc();
        const items: Decoded[] = [];
        for (let i = 0; i < n; i++) items.push(this.value(depth + 1));
        return { $array: type, items };
      }
      case 21: {
        const n = this.enc();
        const items: Decoded[] = [];
        for (let i = 0; i < n; i++) items.push(this.str());
        return items;
      }
      case 22: {
        const n = this.enc();
        const items: Decoded[] = [];
        for (let i = 0; i < n; i++) items.push(this.value(depth + 1));
        return items;
      }
      case 23:
      case 24: {
        const n = this.enc();
        const out: { [k: string]: Decoded } = {};
        for (let i = 0; i < n; i++) {
          const k = this.value(depth + 1);
          out[typeof k === 'string' ? k : JSON.stringify(k)] = this.value(depth + 1);
        }
        return out;
      }
      case 25:
        return { $type: this.type() };
      case 27: {
        const v = this.r.f64(true);
        const unit = this.r.i32(true);
        const names = ['', 'px', 'pt', 'pc', 'in', 'mm', 'cm', '%', 'em', 'ex'];
        return `${v}${names[unit] ?? ''}`;
      }
      case 30: {
        const s = this.str();
        this.strings.push(s);
        return s;
      }
      case 31:
        return this.strings[this.r.u8()] ?? '?';
      case 40:
        return { $formatted: this.type(), value: this.str() };
      case 50: {
        const n = this.enc();
        this.binarySerialized = true;
        return { $binaryFormatter: bytesToBase64(this.r.take(n)) };
      }
      case 60: {
        const type = this.type();
        const len = this.enc();
        const count = this.enc();
        const items: Decoded[] = new Array(Math.min(len, 100000)).fill(null);
        for (let i = 0; i < count; i++) {
          const idx = this.enc();
          items[idx] = this.value(depth + 1);
        }
        return { $array: type, items };
      }
      case 100:
        return null;
      case 101:
        return '';
      case 102:
        return 0;
      case 103:
        return true;
      case 104:
        return false;
    }
    return this.r.fail(`Unknown ViewState token ${t}`, at);
  }
}
