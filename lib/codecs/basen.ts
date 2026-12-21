/** Base58, Base45, Ascii85, Z85 and basE91 encoders / decoders. */

// ── Base58 (Bitcoin alphabet) ───────────────────────────────────────────────

export const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Encode(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  // Repeated division over a base-58 digit array (little-endian).
  const digits: number[] = [];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  return '1'.repeat(zeros) + digits.reverse().map((d) => BASE58_ALPHABET[d]).join('');
}

export function base58Decode(input: string): Uint8Array {
  const s = input.trim();
  let zeros = 0;
  while (zeros < s.length && s[zeros] === '1') zeros++;
  const bytes: number[] = [];
  for (let i = zeros; i < s.length; i++) {
    const v = BASE58_ALPHABET.indexOf(s[i]);
    if (v < 0) throw new Error(`Invalid Base58 character "${s[i]}" at position ${i + 1}`);
    let carry = v;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  return new Uint8Array([...new Array(zeros).fill(0), ...bytes.reverse()]);
}

// ── Base45 (RFC 9285) ───────────────────────────────────────────────────────

const BASE45_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

export function base45Encode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      let n = bytes[i] * 256 + bytes[i + 1];
      const c = n % 45;
      n = (n - c) / 45;
      const d = n % 45;
      const e = (n - d) / 45;
      out += BASE45_ALPHABET[c] + BASE45_ALPHABET[d] + BASE45_ALPHABET[e];
    } else {
      const n = bytes[i];
      out += BASE45_ALPHABET[n % 45] + BASE45_ALPHABET[Math.floor(n / 45)];
    }
  }
  return out;
}

export function base45Decode(input: string): Uint8Array {
  const s = input.replace(/^HC1:/, '');
  if (s.length % 3 === 1) throw new Error('Invalid Base45 length');
  const out: number[] = [];
  const val = (i: number) => {
    const v = BASE45_ALPHABET.indexOf(s[i]);
    if (v < 0) throw new Error(`Invalid Base45 character "${s[i]}" at position ${i + 1}`);
    return v;
  };
  for (let i = 0; i < s.length; i += 3) {
    if (i + 2 < s.length) {
      const n = val(i) + val(i + 1) * 45 + val(i + 2) * 45 * 45;
      if (n > 0xffff) throw new Error(`Invalid Base45 triplet at position ${i + 1}`);
      out.push(n >> 8, n & 0xff);
    } else {
      const n = val(i) + val(i + 1) * 45;
      if (n > 0xff) throw new Error(`Invalid Base45 pair at position ${i + 1}`);
      out.push(n);
    }
  }
  return new Uint8Array(out);
}

// ── Ascii85 (Adobe / btoa) and Z85 (ZeroMQ) ─────────────────────────────────

const Z85_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#';

function encode85(bytes: Uint8Array, digit: (d: number) => string, zShortcut: boolean, pad: boolean): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 4) {
    const chunk = bytes.subarray(i, i + 4);
    const n = chunk.length;
    let value = 0;
    for (let k = 0; k < 4; k++) value = value * 256 + (k < n ? chunk[k] : 0);
    if (zShortcut && n === 4 && value === 0) {
      out += 'z';
      continue;
    }
    let group = '';
    for (let k = 0; k < 5; k++) {
      group = digit(value % 85) + group;
      value = Math.floor(value / 85);
    }
    out += pad || n === 4 ? group : group.slice(0, n + 1);
  }
  return out;
}

export function ascii85Encode(bytes: Uint8Array, delimiters = true): string {
  const body = encode85(bytes, (d) => String.fromCharCode(d + 33), true, false);
  return delimiters ? `<~${body}~>` : body;
}

export function ascii85Decode(input: string): Uint8Array {
  let s = input.trim();
  if (s.startsWith('<~')) s = s.slice(2);
  if (s.endsWith('~>')) s = s.slice(0, -2);
  s = s.replace(/\s/g, '');
  const out: number[] = [];
  let group: number[] = [];
  const flush = (count: number) => {
    let value = 0;
    for (let k = 0; k < 5; k++) value = value * 85 + (k < group.length ? group[k] : 84);
    if (value > 0xffffffff) throw new Error('Invalid Ascii85 group');
    const b = [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
    out.push(...b.slice(0, count));
    group = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (s[i] === 'z' && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    if (c < 33 || c > 117) throw new Error(`Invalid Ascii85 character "${s[i]}" at position ${i + 1}`);
    group.push(c - 33);
    if (group.length === 5) flush(4);
  }
  if (group.length === 1) throw new Error('Invalid Ascii85: a final group needs at least 2 characters');
  if (group.length) flush(group.length - 1);
  return new Uint8Array(out);
}

export function z85Encode(bytes: Uint8Array): string {
  if (bytes.length % 4) throw new Error('Z85 needs a byte length divisible by 4');
  return encode85(bytes, (d) => Z85_ALPHABET[d], false, true);
}

export function z85Decode(input: string): Uint8Array {
  const s = input.trim();
  if (s.length % 5) throw new Error('Z85 text length must be a multiple of 5');
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 5) {
    let value = 0;
    for (let k = 0; k < 5; k++) {
      const v = Z85_ALPHABET.indexOf(s[i + k]);
      if (v < 0) throw new Error(`Invalid Z85 character "${s[i + k]}" at position ${i + k + 1}`);
      value = value * 85 + v;
    }
    if (value > 0xffffffff) throw new Error(`Invalid Z85 group at position ${i + 1}`);
    out.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
  }
  return new Uint8Array(out);
}

// ── basE91 ──────────────────────────────────────────────────────────────────

const BASE91_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_`{|}~"';

export function base91Encode(bytes: Uint8Array): string {
  let b = 0;
  let n = 0;
  let out = '';
  for (const byte of bytes) {
    b |= byte << n;
    n += 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) {
        b >>= 13;
        n -= 13;
      } else {
        v = b & 16383;
        b >>= 14;
        n -= 14;
      }
      out += BASE91_ALPHABET[v % 91] + BASE91_ALPHABET[Math.floor(v / 91)];
    }
  }
  if (n) {
    out += BASE91_ALPHABET[b % 91];
    if (n > 7 || b > 90) out += BASE91_ALPHABET[Math.floor(b / 91)];
  }
  return out;
}

export function base91Decode(input: string): Uint8Array {
  let v = -1;
  let b = 0;
  let n = 0;
  const out: number[] = [];
  const s = input.trim();
  for (let i = 0; i < s.length; i++) {
    const c = BASE91_ALPHABET.indexOf(s[i]);
    if (c < 0) throw new Error(`Invalid basE91 character "${s[i]}" at position ${i + 1}`);
    if (v < 0) {
      v = c;
    } else {
      v += c * 91;
      b |= v << n;
      n += (v & 8191) > 88 ? 13 : 14;
      do {
        out.push(b & 0xff);
        b >>= 8;
        n -= 8;
      } while (n > 7);
      v = -1;
    }
  }
  if (v > -1) out.push((b | (v << n)) & 0xff);
  return new Uint8Array(out);
}
