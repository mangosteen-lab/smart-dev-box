/**
 * Viewers for language-native serialization formats. Everything here only
 * parses bytes into a description: nothing is instantiated, no class is
 * loaded, no opcode is executed.
 */
import { ByteReader, bytesToHex, latin1Decode, utf8Decode, utf8Encode } from './bytes';
import type { Decoded } from './json-io';

// ── PHP serialize() ─────────────────────────────────────────────────────────

/**
 * PHP's format counts string lengths in bytes, so parsing works on UTF-8
 * bytes. Objects become {"__class": "Name", ...props}; private / protected
 * property names lose their \0Class\0 / \0*\0 prefixes.
 */
export function phpUnserialize(input: string): Decoded {
  const bytes = utf8Encode(input.trim());
  const p = new PhpParser(bytes);
  const v = p.value(0);
  if (p.pos !== bytes.length) p.fail('Unexpected data after the value');
  return v;
}

class PhpParser {
  pos = 0;
  private refs: Decoded[] = [];

  constructor(private b: Uint8Array) {}

  fail(msg: string): never {
    throw new Error(`${msg} at byte ${this.pos + 1}`);
  }

  private ch(): string {
    return String.fromCharCode(this.b[this.pos]);
  }

  private expect(c: string) {
    if (this.ch() !== c) this.fail(`Expected "${c}" but found "${this.pos < this.b.length ? this.ch() : 'end of input'}"`);
    this.pos++;
  }

  private until(c: string): string {
    const code = c.charCodeAt(0);
    const end = this.b.indexOf(code, this.pos);
    if (end < 0) this.fail(`Missing "${c}"`);
    const s = latin1Decode(this.b.subarray(this.pos, end));
    this.pos = end + 1;
    return s;
  }

  private int(term: string): number {
    const s = this.until(term);
    if (!/^[+-]?\d+$/.test(s)) this.fail(`Invalid integer "${s}"`);
    return Number(s);
  }

  private str(len: number): string {
    this.expect('"');
    if (this.pos + len > this.b.length) this.fail('String runs past the end of the input');
    const s = utf8Decode(this.b.subarray(this.pos, this.pos + len));
    this.pos += len;
    this.expect('"');
    return s;
  }

  value(depth: number): Decoded {
    if (depth > 512) this.fail('Nesting too deep');
    if (this.pos >= this.b.length) this.fail('Unexpected end of input');
    const type = this.ch();
    this.pos++;
    if (type === 'N') {
      this.expect(';');
      return this.keep(null);
    }
    this.expect(':');
    switch (type) {
      case 'b': {
        const v = this.int(';');
        return this.keep(v !== 0);
      }
      case 'i': {
        const s = this.until(';');
        if (!/^[+-]?\d+$/.test(s)) this.fail(`Invalid integer "${s}"`);
        const n = Number(s);
        return this.keep(Number.isSafeInteger(n) ? n : BigInt(s));
      }
      case 'd': {
        const s = this.until(';');
        const n = s === 'INF' ? Infinity : s === '-INF' ? -Infinity : s === 'NAN' ? NaN : Number(s);
        if (Number.isNaN(n) && s !== 'NAN') this.fail(`Invalid float "${s}"`);
        return this.keep(n);
      }
      case 's': {
        const v = this.str(this.int(':'));
        this.expect(';');
        return this.keep(v);
      }
      case 'S': {
        // Escaped string (\xx hex escapes), used by some PHP 6 builds.
        const len = this.int(':');
        this.expect('"');
        const out: number[] = [];
        while (out.length < len) {
          if (this.b[this.pos] === 0x5c) {
            out.push(parseInt(latin1Decode(this.b.subarray(this.pos + 1, this.pos + 3)), 16));
            this.pos += 3;
          } else out.push(this.b[this.pos++]);
        }
        this.expect('"');
        this.expect(';');
        return this.keep(utf8Decode(new Uint8Array(out)));
      }
      case 'a': {
        const n = this.int(':');
        this.expect('{');
        const slot = this.refs.length;
        this.refs.push(null);
        const pairs: [string | number, Decoded][] = [];
        for (let i = 0; i < n; i++) {
          const k = this.key();
          pairs.push([k, this.value(depth + 1)]);
        }
        this.expect('}');
        // A list (keys 0..n-1 in order) becomes a JSON array.
        const isList = pairs.every(([k], i) => k === i);
        // Maps keep PHP's key order (a JS object would move integer keys first).
        const v: Decoded = isList ? pairs.map(([, x]) => x) : new Map(pairs.map(([k, x]) => [String(k), x] as [Decoded, Decoded]));
        this.refs[slot] = v;
        return v;
      }
      case 'O':
      case 'C': {
        const cls = this.str(this.int(':'));
        this.expect(':');
        const n = this.int(':');
        this.expect('{');
        if (type === 'C') {
          // Custom serialization (Serializable): opaque payload of n bytes.
          const data = utf8Decode(this.b.subarray(this.pos, this.pos + n));
          this.pos += n;
          this.expect('}');
          return this.keep({ __class: cls, __serialized: data });
        }
        const obj: { [k: string]: Decoded } = { __class: cls };
        const slot = this.refs.length;
        this.refs.push(obj);
        for (let i = 0; i < n; i++) {
          const k = String(this.key());
          obj[cleanProp(k)] = this.value(depth + 1);
        }
        this.expect('}');
        this.refs[slot] = obj;
        return obj;
      }
      case 'E': {
        // PHP 8.1 enum: E:len:"Class:Case";
        const v = this.str(this.int(':'));
        this.expect(';');
        return this.keep({ __enum: v });
      }
      case 'r':
      case 'R': {
        const idx = this.int(';');
        const target = this.refs[idx - 1];
        const v: Decoded = target !== undefined ? target : { __ref: idx };
        if (type === 'r') this.refs.push(v);
        return v;
      }
    }
    this.pos--;
    return this.fail(`Unknown type "${type}"`);
  }

  private key(): string | number {
    const t = this.ch();
    if (t !== 'i' && t !== 's') this.fail('Array keys must be integers or strings');
    this.pos += 2;
    if (t === 'i') return this.int(';');
    const k = this.str(this.int(':'));
    this.expect(';');
    return k;
  }

  private keep(v: Decoded): Decoded {
    this.refs.push(v);
    return v;
  }
}

function cleanProp(k: string): string {
  if (k.startsWith('\0*\0')) return k.slice(3);
  const m = /^\0([^\0]+)\0([\s\S]*)$/.exec(k);
  return m ? m[2] : k;
}

export function phpSerialize(value: Decoded, depth = 0): string {
  if (depth > 512) throw new Error('Nesting too deep');
  const s = (x: string) => `s:${utf8Encode(x).length}:"${x}";`;
  if (value === null || value === undefined) return 'N;';
  if (typeof value === 'boolean') return `b:${value ? 1 : 0};`;
  if (typeof value === 'bigint') return `i:${value};`;
  if (typeof value === 'number') {
    if (Number.isInteger(value) && Number.isSafeInteger(value)) return `i:${value};`;
    if (Number.isNaN(value)) return 'd:NAN;';
    if (!Number.isFinite(value)) return value > 0 ? 'd:INF;' : 'd:-INF;';
    return `d:${value};`;
  }
  if (typeof value === 'string') return s(value);
  if (value instanceof Uint8Array) return `s:${value.length}:"${latin1Decode(value)}";`;
  if (value instanceof Date) return s(value.toISOString());
  if (Array.isArray(value)) {
    return `a:${value.length}:{${value.map((v, i) => `i:${i};${phpSerialize(v, depth + 1)}`).join('')}}`;
  }
  const entries: [string, Decoded][] =
    value instanceof Map ? [...value.entries()].map(([k, v]) => [String(k), v]) : Object.entries(value);
  const cls = entries.find(([k]) => k === '__class');
  const body = entries
    .filter(([k]) => !(cls && k === '__class'))
    .map(([k, v]) => (/^(0|-?[1-9]\d*)$/.test(k) && !cls ? `i:${k};` : s(k)) + phpSerialize(v, depth + 1))
    .join('');
  const count = entries.length - (cls ? 1 : 0);
  if (cls && typeof cls[1] === 'string') return `O:${utf8Encode(cls[1]).length}:"${cls[1]}":${count}:{${body}}`;
  return `a:${count}:{${body}}`;
}

// ── Java Object Serialization Stream ────────────────────────────────────────

const TC = {
  NULL: 0x70,
  REFERENCE: 0x71,
  CLASSDESC: 0x72,
  OBJECT: 0x73,
  STRING: 0x74,
  ARRAY: 0x75,
  CLASS: 0x76,
  BLOCKDATA: 0x77,
  ENDBLOCKDATA: 0x78,
  RESET: 0x79,
  BLOCKDATALONG: 0x7a,
  EXCEPTION: 0x7b,
  LONGSTRING: 0x7c,
  PROXYCLASSDESC: 0x7d,
  ENUM: 0x7e,
};
const BASE_HANDLE = 0x7e0000;

interface JavaField {
  type: string;
  name: string;
  className?: string;
}

interface JavaClassDesc {
  name: string;
  serialVersionUID: string;
  flags: number;
  fields: JavaField[];
  annotations: Decoded[];
  superClass: JavaClassDesc | null;
  proxyInterfaces?: string[];
}

const PRIM: Record<string, string> = { B: 'byte', C: 'char', D: 'double', F: 'float', I: 'int', J: 'long', S: 'short', Z: 'boolean' };

/** Field descriptor ("Ljava/lang/String;", "[I") to a Java type name. */
export function javaTypeName(desc: string): string {
  let dims = 0;
  while (desc[dims] === '[') dims++;
  const base = desc.slice(dims);
  const name = PRIM[base] ?? (base.startsWith('L') ? base.slice(1, -1).replace(/\//g, '.') : base);
  return name + '[]'.repeat(dims);
}

/**
 * Parses a Java serialization stream (AC ED 00 05) and describes its
 * contents. Classes are never loaded: data written by custom writeObject
 * methods is shown as block data after the declared fields.
 */
export function javaDeserializeView(bytes: Uint8Array): { contents: Decoded[]; classes: string[] } {
  const p = new JavaStream(bytes);
  return p.run();
}

class JavaStream {
  private r: ByteReader;
  private handles: unknown[] = [];
  private classes = new Set<string>();

  constructor(bytes: Uint8Array) {
    this.r = new ByteReader(bytes);
  }

  run(): { contents: Decoded[]; classes: string[] } {
    if (this.r.remaining < 4 || this.r.u16() !== 0xaced) throw new Error('Not a Java serialization stream: it must start with AC ED (rO0 in Base64)');
    const version = this.r.u16();
    if (version !== 5) throw new Error(`Unsupported stream version ${version}`);
    const contents: Decoded[] = [];
    while (this.r.remaining > 0) contents.push(this.content(0));
    return { contents, classes: [...this.classes] };
  }

  private newHandle(v: unknown): number {
    this.handles.push(v);
    return this.handles.length - 1;
  }

  private utf(): string {
    return javaModifiedUtf8(this.r.take(this.r.u16()));
  }

  private longUtf(): string {
    const len = this.r.u64();
    if (len > BigInt(this.r.remaining)) this.r.fail('Long string runs past the end');
    return javaModifiedUtf8(this.r.take(Number(len)));
  }

  private content(depth: number): Decoded {
    if (depth > 256) this.r.fail('Nesting too deep');
    const tc = this.r.peek();
    if (tc === TC.BLOCKDATA) {
      this.r.u8();
      return { $blockData: bytesToHex(this.r.take(this.r.u8()), ' ') };
    }
    if (tc === TC.BLOCKDATALONG) {
      this.r.u8();
      return { $blockData: bytesToHex(this.r.take(this.r.u32()), ' ') };
    }
    return this.object(depth);
  }

  private object(depth: number): Decoded {
    const at = this.r.pos;
    const tc = this.r.u8();
    switch (tc) {
      case TC.NULL:
        return null;
      case TC.REFERENCE: {
        const h = this.r.u32() - BASE_HANDLE;
        const target = this.handles[h];
        if (target === undefined) this.r.fail(`Unknown handle 0x${(h + BASE_HANDLE).toString(16)}`, at);
        if (typeof target === 'string') return target;
        if (isClassDesc(target)) return { $classRef: target.name };
        return { $ref: `0x${(h + BASE_HANDLE).toString(16)}`, ...(target && typeof target === 'object' && '$class' in target ? { $class: (target as { $class: Decoded }).$class } : {}) };
      }
      case TC.STRING: {
        const s = this.utf();
        this.newHandle(s);
        return s;
      }
      case TC.LONGSTRING: {
        const s = this.longUtf();
        this.newHandle(s);
        return s;
      }
      case TC.CLASS: {
        const desc = this.classDesc(depth);
        const v = { $javaClass: desc?.name ?? null };
        this.newHandle(v);
        return v;
      }
      case TC.CLASSDESC:
      case TC.PROXYCLASSDESC: {
        this.r.pos--;
        const desc = this.classDesc(depth);
        return { $classDesc: desc ? describeClass(desc) : null };
      }
      case TC.ENUM: {
        const desc = this.classDesc(depth);
        const v: { [k: string]: Decoded } = { $enum: desc?.name ?? null };
        this.newHandle(v);
        const constant = this.object(depth + 1);
        v.constant = constant;
        return v;
      }
      case TC.ARRAY: {
        const desc = this.classDesc(depth);
        const out: { [k: string]: Decoded } = { $class: desc ? javaTypeName(desc.name) : null };
        this.newHandle(out);
        const n = this.r.i32();
        if (n < 0 || n > this.r.remaining * 8 + 8) this.r.fail(`Invalid array length ${n}`);
        const elem = desc?.name.slice(1) ?? 'L';
        const items: Decoded[] = [];
        if (elem.length === 1 && elem in PRIM) {
          if (elem === 'B') {
            out.hex = bytesToHex(this.r.take(n));
            return out;
          }
          for (let i = 0; i < n; i++) items.push(this.prim(elem));
        } else {
          for (let i = 0; i < n; i++) items.push(this.object(depth + 1));
        }
        out.values = items;
        return out;
      }
      case TC.OBJECT: {
        const desc = this.classDesc(depth);
        const obj: { [k: string]: Decoded } = { $class: desc?.name ?? null };
        this.newHandle(obj);
        // Superclass data comes first.
        const chain: JavaClassDesc[] = [];
        for (let d = desc; d; d = d.superClass) chain.unshift(d);
        for (const d of chain) {
          const target: { [k: string]: Decoded } = d === desc ? obj : {};
          const SC_SERIALIZABLE = 0x02;
          const SC_WRITE_METHOD = 0x01;
          const SC_EXTERNALIZABLE = 0x04;
          const SC_BLOCK_DATA = 0x08;
          if (d.flags & SC_EXTERNALIZABLE) {
            if (!(d.flags & SC_BLOCK_DATA)) this.r.fail(`Externalizable class ${d.name} uses protocol 1; its data cannot be read without the class`);
            target.$externalData = this.annotations(depth);
          } else if (d.flags & SC_SERIALIZABLE) {
            for (const f of d.fields) {
              target[f.name] = f.type.length === 1 && f.type in PRIM ? this.prim(f.type) : this.object(depth + 1);
            }
            if (d.flags & SC_WRITE_METHOD) {
              const extra = this.annotations(depth);
              if (extra.length) target.$writeObject = extra;
            }
          }
          if (d !== desc && Object.keys(target).length) obj[`$super:${d.name}`] = target;
        }
        // Keep $class first and superclass data before the class's own fields.
        return friendly(reorder(obj) as { [k: string]: Decoded });
      }
      case TC.EXCEPTION:
        return { $exception: this.object(depth + 1) };
      case TC.RESET:
        this.handles = [];
        return { $reset: true };
      case TC.BLOCKDATA:
      case TC.BLOCKDATALONG:
        this.r.pos--;
        return this.content(depth);
    }
    return this.r.fail(`Unknown type code 0x${tc.toString(16)}`, at);
  }

  private prim(t: string): Decoded {
    switch (t) {
      case 'B':
        return (this.r.u8() << 24) >> 24;
      case 'C':
        return String.fromCharCode(this.r.u16());
      case 'D':
        return this.r.f64();
      case 'F':
        return this.r.f32();
      case 'I':
        return this.r.i32();
      case 'J': {
        const v = this.r.i64();
        return Number.isSafeInteger(Number(v)) ? Number(v) : v;
      }
      case 'S':
        return this.r.i16();
      case 'Z':
        return this.r.u8() !== 0;
    }
    return this.r.fail(`Unknown primitive type "${t}"`);
  }

  private annotations(depth: number): Decoded[] {
    const out: Decoded[] = [];
    while (this.r.peek() !== TC.ENDBLOCKDATA) {
      if (this.r.remaining === 0) this.r.fail('Missing end of block data');
      out.push(this.content(depth + 1));
    }
    this.r.u8();
    return out;
  }

  private classDesc(depth: number): JavaClassDesc | null {
    const at = this.r.pos;
    const tc = this.r.u8();
    if (tc === TC.NULL) return null;
    if (tc === TC.REFERENCE) {
      const target = this.handles[this.r.u32() - BASE_HANDLE];
      if (!isClassDesc(target)) this.r.fail('Reference is not a class descriptor', at);
      return target;
    }
    if (tc === TC.PROXYCLASSDESC) {
      const desc: JavaClassDesc = { name: '$Proxy', serialVersionUID: '0', flags: 0x02, fields: [], annotations: [], superClass: null, proxyInterfaces: [] };
      this.newHandle(desc);
      const n = this.r.i32();
      for (let i = 0; i < n; i++) desc.proxyInterfaces!.push(this.utf());
      desc.name = `$Proxy(${desc.proxyInterfaces!.join(', ')})`;
      desc.annotations = this.annotations(depth);
      desc.superClass = this.classDesc(depth + 1);
      return desc;
    }
    if (tc !== TC.CLASSDESC) this.r.fail(`Expected a class descriptor, found 0x${tc.toString(16)}`, at);
    const name = this.utf();
    const uid = this.r.i64();
    const desc: JavaClassDesc = { name, serialVersionUID: uid.toString(), flags: 0, fields: [], annotations: [], superClass: null };
    this.newHandle(desc);
    this.classes.add(name.startsWith('[') ? javaTypeName(name) : name);
    desc.flags = this.r.u8();
    const count = this.r.u16();
    for (let i = 0; i < count; i++) {
      const code = String.fromCharCode(this.r.u8());
      const fname = this.utf();
      if (code === 'L' || code === '[') {
        const cn = this.object(depth + 1);
        desc.fields.push({ type: code, name: fname, className: typeof cn === 'string' ? cn : undefined });
      } else {
        if (!(code in PRIM)) this.r.fail(`Invalid field type code "${code}"`);
        desc.fields.push({ type: code, name: fname });
      }
    }
    desc.annotations = this.annotations(depth);
    desc.superClass = this.classDesc(depth + 1);
    return desc;
  }
}

function isClassDesc(v: unknown): v is JavaClassDesc {
  return !!v && typeof v === 'object' && 'serialVersionUID' in v && 'fields' in v;
}

function describeClass(d: JavaClassDesc): Decoded {
  return {
    name: d.name,
    serialVersionUID: d.serialVersionUID,
    fields: d.fields.map((f) => `${f.className ? javaTypeName(f.className) : PRIM[f.type]} ${f.name}`),
    superClass: d.superClass ? describeClass(d.superClass) : null,
  };
}

const BOXED = new Set(['java.lang.Integer', 'java.lang.Long', 'java.lang.Short', 'java.lang.Byte', 'java.lang.Double', 'java.lang.Float', 'java.lang.Boolean', 'java.lang.Character']);
const MAPS = new Set(['java.util.HashMap', 'java.util.LinkedHashMap', 'java.util.Hashtable', 'java.util.TreeMap', 'java.util.concurrent.ConcurrentHashMap', 'java.util.Properties', 'java.util.IdentityHashMap', 'java.util.WeakHashMap']);
const LISTS = new Set(['java.util.ArrayList', 'java.util.LinkedList', 'java.util.HashSet', 'java.util.LinkedHashSet', 'java.util.TreeSet', 'java.util.ArrayDeque', 'java.util.PriorityQueue', 'java.util.concurrent.CopyOnWriteArrayList']);

/** Written data of a class: its own $writeObject, or one of its superclasses'. */
function writtenData(obj: { [k: string]: Decoded }): Decoded[] | null {
  if (Array.isArray(obj.$writeObject)) return obj.$writeObject;
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('$super:') && v && typeof v === 'object' && Array.isArray((v as { $writeObject?: Decoded }).$writeObject)) {
      return (v as { $writeObject: Decoded[] }).$writeObject;
    }
  }
  return null;
}

const isBlock = (v: Decoded) => !!v && typeof v === 'object' && !Array.isArray(v) && '$blockData' in (v as object);

/**
 * Well-known JDK classes shown by meaning instead of by wire layout: boxed
 * numbers become plain values, maps get "entries", collections get "items",
 * Date becomes an ISO string. Anything unexpected keeps the raw layout.
 */
function friendly(obj: { [k: string]: Decoded }): Decoded {
  const cls = typeof obj.$class === 'string' ? obj.$class : '';
  if (BOXED.has(cls) && 'value' in obj) return obj.value;
  const data = writtenData(obj);
  if (!data) return obj;
  const values = data.filter((v) => !isBlock(v));
  if (MAPS.has(cls) || [...Object.keys(obj)].some((k) => MAPS.has(k.slice(7)))) {
    if (values.length % 2) return obj;
    const entries = new Map<Decoded, Decoded>();
    for (let i = 0; i < values.length; i += 2) entries.set(typeof values[i] === 'string' ? values[i] : toKey(values[i]), values[i + 1]);
    return { $class: cls, entries };
  }
  if (LISTS.has(cls)) {
    // TreeSet / PriorityQueue write a comparator first.
    const items = cls === 'java.util.TreeSet' || cls === 'java.util.PriorityQueue' ? values.slice(values.length && values[0] === null ? 1 : 0) : values;
    return { $class: cls, items };
  }
  if (cls === 'java.util.Date' && data.length === 1 && isBlock(data[0])) {
    const hex = String((data[0] as { $blockData: string }).$blockData).replace(/ /g, '');
    if (hex.length === 16) {
      const ms = Number(BigInt.asIntN(64, BigInt('0x' + hex)));
      return { $class: cls, value: new Date(ms).toISOString() };
    }
  }
  return obj;
}

function toKey(v: Decoded): string {
  if (v === null || typeof v !== 'object') return String(v);
  return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));
}

function reorder(obj: { [k: string]: Decoded }): Decoded {
  const out: { [k: string]: Decoded } = { $class: obj.$class };
  for (const k of Object.keys(obj)) if (k.startsWith('$super:')) out[k] = obj[k];
  for (const k of Object.keys(obj)) if (k !== '$class' && !k.startsWith('$super:')) out[k] = obj[k];
  return out;
}

/** Java's "modified UTF-8": NUL as C0 80, supplementary characters as surrogate pairs. */
export function javaModifiedUtf8(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const c = b[i];
    if (c < 0x80) {
      s += String.fromCharCode(c);
      i++;
    } else if ((c & 0xe0) === 0xc0 && i + 1 < b.length) {
      s += String.fromCharCode(((c & 0x1f) << 6) | (b[i + 1] & 0x3f));
      i += 2;
    } else if ((c & 0xf0) === 0xe0 && i + 2 < b.length) {
      s += String.fromCharCode(((c & 0x0f) << 12) | ((b[i + 1] & 0x3f) << 6) | (b[i + 2] & 0x3f));
      i += 3;
    } else {
      s += '�';
      i++;
    }
  }
  return s;
}

// ── Python pickle (disassembly only) ────────────────────────────────────────

interface PickleOp {
  name: string;
  arg?: 'u1' | 'u2' | 'i4' | 'u4' | 'u8' | 'line' | 'line2' | 'str1' | 'str4' | 'str8' | 'ustr1' | 'ustr4' | 'ustr8' | 'long1' | 'long4' | 'f8' | 'strline' | 'unicodeline';
}

const PICKLE_OPS: Record<number, PickleOp> = {
  0x28: { name: 'MARK' },
  0x2e: { name: 'STOP' },
  0x30: { name: 'POP' },
  0x31: { name: 'POP_MARK' },
  0x32: { name: 'DUP' },
  0x46: { name: 'FLOAT', arg: 'line' },
  0x49: { name: 'INT', arg: 'line' },
  0x4a: { name: 'BININT', arg: 'i4' },
  0x4b: { name: 'BININT1', arg: 'u1' },
  0x4c: { name: 'LONG', arg: 'line' },
  0x4d: { name: 'BININT2', arg: 'u2' },
  0x4e: { name: 'NONE' },
  0x50: { name: 'PERSID', arg: 'line' },
  0x51: { name: 'BINPERSID' },
  0x52: { name: 'REDUCE' },
  0x53: { name: 'STRING', arg: 'strline' },
  0x54: { name: 'BINSTRING', arg: 'str4' },
  0x55: { name: 'SHORT_BINSTRING', arg: 'str1' },
  0x56: { name: 'UNICODE', arg: 'unicodeline' },
  0x58: { name: 'BINUNICODE', arg: 'ustr4' },
  0x61: { name: 'APPEND' },
  0x62: { name: 'BUILD' },
  0x63: { name: 'GLOBAL', arg: 'line2' },
  0x64: { name: 'DICT' },
  0x7d: { name: 'EMPTY_DICT' },
  0x65: { name: 'APPENDS' },
  0x67: { name: 'GET', arg: 'line' },
  0x68: { name: 'BINGET', arg: 'u1' },
  0x69: { name: 'INST', arg: 'line2' },
  0x6a: { name: 'LONG_BINGET', arg: 'u4' },
  0x6c: { name: 'LIST' },
  0x5d: { name: 'EMPTY_LIST' },
  0x6f: { name: 'OBJ' },
  0x70: { name: 'PUT', arg: 'line' },
  0x71: { name: 'BINPUT', arg: 'u1' },
  0x72: { name: 'LONG_BINPUT', arg: 'u4' },
  0x73: { name: 'SETITEM' },
  0x74: { name: 'TUPLE' },
  0x29: { name: 'EMPTY_TUPLE' },
  0x75: { name: 'SETITEMS' },
  0x47: { name: 'BINFLOAT', arg: 'f8' },
  0x80: { name: 'PROTO', arg: 'u1' },
  0x81: { name: 'NEWOBJ' },
  0x82: { name: 'EXT1', arg: 'u1' },
  0x83: { name: 'EXT2', arg: 'u2' },
  0x84: { name: 'EXT4', arg: 'i4' },
  0x85: { name: 'TUPLE1' },
  0x86: { name: 'TUPLE2' },
  0x87: { name: 'TUPLE3' },
  0x88: { name: 'NEWTRUE' },
  0x89: { name: 'NEWFALSE' },
  0x8a: { name: 'LONG1', arg: 'long1' },
  0x8b: { name: 'LONG4', arg: 'long4' },
  0x42: { name: 'BINBYTES', arg: 'str4' },
  0x43: { name: 'SHORT_BINBYTES', arg: 'str1' },
  0x8c: { name: 'SHORT_BINUNICODE', arg: 'ustr1' },
  0x8d: { name: 'BINUNICODE8', arg: 'ustr8' },
  0x8e: { name: 'BINBYTES8', arg: 'str8' },
  0x8f: { name: 'EMPTY_SET' },
  0x90: { name: 'ADDITEMS' },
  0x91: { name: 'FROZENSET' },
  0x92: { name: 'NEWOBJ_EX' },
  0x93: { name: 'STACK_GLOBAL' },
  0x94: { name: 'MEMOIZE' },
  0x95: { name: 'FRAME', arg: 'u8' },
  0x96: { name: 'BYTEARRAY8', arg: 'str8' },
  0x97: { name: 'NEXT_BUFFER' },
  0x98: { name: 'READONLY_BUFFER' },
};

/** Globals that can run code or touch the system when a pickle is loaded. */
const DANGEROUS_GLOBALS = /^(os|posix|nt|subprocess|builtins|__builtin__|sys|shutil|socket|pty|commands|importlib|runpy|code|ctypes|pickle|marshal|types|webbrowser)\b|\b(eval|exec|compile|system|popen|spawn\w*|getattr|__import__|open|apply)$/;

export interface PickleDisassembly {
  protocol: number | null;
  listing: string;
  globals: string[];
  dangerous: string[];
}

function pyRepr(s: string): string {
  return "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + "'";
}

function bytesRepr(b: Uint8Array): string {
  let s = "b'";
  for (const c of b.subarray(0, 256)) {
    if (c === 0x5c) s += '\\\\';
    else if (c === 0x27) s += "\\'";
    else if (c >= 32 && c < 127) s += String.fromCharCode(c);
    else s += '\\x' + c.toString(16).padStart(2, '0');
  }
  return s + "'" + (b.length > 256 ? ` …(${b.length} bytes)` : '');
}

/**
 * Lists a pickle's opcodes like Python's pickletools.dis, without running
 * any of them. Imports (GLOBAL / STACK_GLOBAL / INST) are collected and the
 * dangerous ones are flagged.
 */
export function pickleDisassemble(bytes: Uint8Array): PickleDisassembly {
  const r = new ByteReader(bytes);
  const lines: string[] = [];
  const globals: string[] = [];
  let protocol: number | null = null;
  let indent = 0;
  // Track recent string pushes so STACK_GLOBAL can name its module/attribute.
  const recentStrings: string[] = [];
  const posWidth = String(bytes.length).length;
  const readLine = () => {
    const end = bytes.indexOf(0x0a, r.pos);
    if (end < 0) r.fail('Missing newline');
    const s = latin1Decode(bytes.subarray(r.pos, end));
    r.pos = end + 1;
    return s;
  };
  for (;;) {
    if (r.remaining === 0) {
      lines.push('(no STOP opcode: the pickle is truncated)');
      break;
    }
    const at = r.pos;
    const code = r.u8();
    const op = PICKLE_OPS[code];
    if (!op) r.fail(`Unknown opcode 0x${code.toString(16)}`, at);
    let argText = '';
    let pushedString: string | null = null;
    switch (op.arg) {
      case 'u1':
        argText = String(r.u8());
        break;
      case 'u2':
        argText = String(r.u16(true));
        break;
      case 'i4':
        argText = String(r.i32(true));
        break;
      case 'u4':
        argText = String(r.u32(true));
        break;
      case 'u8':
        argText = String(r.u64(true));
        break;
      case 'f8':
        argText = String(r.f64());
        break;
      case 'line':
        argText = readLine();
        break;
      case 'strline':
      case 'unicodeline':
        argText = readLine();
        break;
      case 'line2': {
        const mod = readLine();
        const name = readLine();
        argText = `${pyRepr(mod)} ${pyRepr(name)}`;
        globals.push(`${mod}.${name}`);
        break;
      }
      case 'str1':
      case 'str4':
      case 'str8': {
        const n = op.arg === 'str1' ? r.u8() : op.arg === 'str4' ? r.u32(true) : Number(r.u64(true));
        const b = r.take(n);
        argText = op.name.includes('STRING') ? pyRepr(latin1Decode(b)) : bytesRepr(b);
        if (op.name.includes('STRING')) pushedString = latin1Decode(b);
        break;
      }
      case 'ustr1':
      case 'ustr4':
      case 'ustr8': {
        const n = op.arg === 'ustr1' ? r.u8() : op.arg === 'ustr4' ? r.u32(true) : Number(r.u64(true));
        const s = utf8Decode(r.take(n));
        argText = pyRepr(s.length > 500 ? s.slice(0, 500) + '…' : s);
        pushedString = s;
        break;
      }
      case 'long1':
      case 'long4': {
        const n = op.arg === 'long1' ? r.u8() : r.u32(true);
        const b = r.take(n);
        let v = BigInt(0);
        for (let i = b.length - 1; i >= 0; i--) v = (v << BigInt(8)) | BigInt(b[i]);
        if (n && b[n - 1] & 0x80) v -= BigInt(1) << BigInt(8 * n);
        argText = v.toString();
        break;
      }
    }
    if (op.name === 'PROTO') protocol = Number(argText);
    if (op.name === 'STACK_GLOBAL') {
      const [mod, name] = recentStrings.slice(-2);
      if (mod !== undefined && name !== undefined) {
        globals.push(`${mod}.${name}`);
        argText = `(${pyRepr(mod)} ${pyRepr(name)})`;
      }
    }
    if (pushedString !== null) recentStrings.push(pushedString);
    else if (!['MEMOIZE', 'BINPUT', 'LONG_BINPUT', 'PUT', 'FRAME'].includes(op.name)) recentStrings.length = 0;
    if (['POP_MARK', 'TUPLE', 'LIST', 'DICT', 'APPENDS', 'SETITEMS', 'ADDITEMS', 'FROZENSET', 'OBJ', 'INST', 'BUILD_MARK'].includes(op.name)) {
      indent = Math.max(0, indent - 1);
    }
    lines.push(`${String(at).padStart(posWidth)}: ${'    '.repeat(indent)}${op.name.padEnd(17)} ${argText}`.trimEnd());
    if (op.name === 'MARK') indent++;
    if (op.name === 'STOP') break;
    if (lines.length > 200_000) {
      lines.push('… (listing truncated)');
      break;
    }
  }
  if (r.remaining > 0) lines.push(`(${r.remaining} byte(s) after STOP)`);
  const dangerous = [...new Set(globals.filter((g) => DANGEROUS_GLOBALS.test(g)))];
  return { protocol, listing: lines.join('\n'), globals: [...new Set(globals)], dangerous };
}
