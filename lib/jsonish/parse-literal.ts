/**
 * Recursive-descent parser for the quoted "literal" family: strict JSON, JSONC,
 * JSON5 / JS object literals, Python repr, Ruby hash inspect, PHP var_export /
 * short arrays and MongoDB shell output.
 *
 * In lenient mode it accepts the union of their syntax and records which
 * dialect-specific features it saw, so detection can name the dialect afterwards.
 * Only escape handling differs by dialect (e.g. PHP single quotes keep `\n` as is).
 */
import type { JsonishNode, ObjectEntry, WrapperKind } from './ast';
import { NULL, num, str } from './ast';
import { JsonishError, WarningSink } from './errors';
import { MAX_DEPTH, describeChar, isIdentPart, isIdentStart } from './text';

export type EscapeMode = 'json' | 'js' | 'python' | 'ruby' | 'php';

export interface LiteralOptions {
  /** RFC 8259 only (plus comments / trailing commas when those flags are set). */
  strict?: boolean;
  comments?: boolean;
  trailingCommas?: boolean;
  escapes: EscapeMode;
}

export type Feature =
  | 'comment'
  | 'hashComment'
  | 'trailingComma'
  | 'singleQuote'
  | 'unquotedKey'
  | 'jsSpecial'
  | 'jsNumber'
  | 'pyKeyword'
  | 'pyTuple'
  | 'pySet'
  | 'pyCtor'
  | 'pyStrPrefix'
  | 'pyFloatSpecial'
  | 'pyRepr'
  | 'arrow'
  | 'rubySymbol'
  | 'rubyNil'
  | 'phpArray'
  | 'phpKeyword'
  | 'mongoCtor';

interface Arg {
  name?: string;
  node: JsonishNode;
}

const PY_CTORS = new Set([
  'Decimal', 'datetime', 'date', 'time', 'timedelta', 'timezone', 'tzutc', 'UUID', 'OrderedDict',
  'defaultdict', 'dict', 'set', 'frozenset', 'tuple', 'list', 'float', 'Counter', 'deque',
]);
const MONGO_CTORS = new Set([
  'ObjectId', 'ObjectID', 'ISODate', 'Date', 'new Date', 'NumberLong', 'Long', 'NumberInt',
  'Int32', 'NumberDecimal', 'Decimal128', 'Timestamp', 'BinData', 'Binary', 'MinKey', 'MaxKey', 'DBRef',
]);

export class LiteralParser {
  pos: number;
  readonly features = new Set<Feature>();
  private readonly strict: boolean;

  constructor(
    private readonly src: string,
    private readonly opts: LiteralOptions,
    private readonly warn: WarningSink,
    start = 0,
    private readonly end = src.length,
  ) {
    this.pos = start;
    this.strict = !!opts.strict;
  }

  /** Parses exactly one value spanning [start, end), allowing surrounding whitespace. */
  parseDocument(): JsonishNode {
    if (this.src.charCodeAt(this.pos) === 0xfeff) this.pos++;
    this.ws();
    if (this.pos >= this.end) this.fail('Unexpected end of input: expected a value');
    const value = this.value(0);
    this.ws();
    if (this.pos < this.end) {
      this.fail(`Unexpected ${describeChar(this.src[this.pos])} after the end of the value`);
    }
    return value;
  }

  fail(reason: string, at = this.pos): never {
    throw new JsonishError(reason, this.src, at);
  }

  // ── Whitespace and comments ────────────────────────────────────────────────

  private ws() {
    const { src, end } = this;
    while (this.pos < end) {
      const c = src.charCodeAt(this.pos);
      if (c === 32 || c === 9 || c === 10 || c === 13) {
        this.pos++;
      } else if (!this.strict && (c === 11 || c === 12 || c === 0xa0 || c === 0xfeff || c === 0x2028 || c === 0x2029)) {
        this.pos++;
      } else if (c === 47 /* / */ && this.pos + 1 < end) {
        const n = src.charCodeAt(this.pos + 1);
        if (n !== 47 && n !== 42) return;
        if (this.strict && !this.opts.comments) this.fail('Comments are not allowed in strict JSON');
        this.features.add('comment');
        if (n === 47) {
          const nl = src.indexOf('\n', this.pos);
          this.pos = nl === -1 || nl > end ? end : nl + 1;
        } else {
          const close = src.indexOf('*/', this.pos + 2);
          if (close === -1 || close + 2 > end) this.fail('Unterminated /* comment');
          this.pos = close + 2;
        }
      } else if (c === 35 /* # */ && !this.strict && this.opts.escapes !== 'js') {
        this.features.add('hashComment');
        const nl = src.indexOf('\n', this.pos);
        this.pos = nl === -1 || nl > end ? end : nl + 1;
      } else {
        return;
      }
    }
  }

  private peek(offset = 0): string {
    const i = this.pos + offset;
    return i < this.end ? this.src[i] : '';
  }

  // ── Values ────────────────────────────────────────────────────────────────

  private value(depth: number): JsonishNode {
    if (depth > MAX_DEPTH) this.fail(`Nesting deeper than ${MAX_DEPTH} levels`);
    const c = this.peek();
    switch (c) {
      case '{':
        return this.object(depth);
      case '[':
        return this.sequence(']', depth, this.pos++);
      case '"':
        return str(this.string('"', ''));
      case "'":
        if (this.strict) this.fail('Strings must use double quotes in strict JSON');
        return str(this.string("'", ''));
      case '`':
        if (this.strict) this.fail('Unexpected character "`"');
        return str(this.string('`', ''));
      case '(':
        if (this.strict) this.fail('Unexpected character "("');
        return this.paren(depth);
      case ':':
        if (this.strict) this.fail('Unexpected character ":"');
        return this.rubySymbol();
      case '<':
        if (this.strict) this.fail('Unexpected character "<"');
        return this.angleRepr();
      case '':
        return this.fail('Unexpected end of input: expected a value');
    }
    if (c === '-' || c === '+' || c === '.' || (c >= '0' && c <= '9')) return this.number();
    if (isIdentStart(c) || c === '\\') return this.identValue(depth);
    return this.fail(`Unexpected ${describeChar(c)}`);
  }

  private object(depth: number): JsonishNode {
    const open = this.pos++;
    const entries: ObjectEntry[] = [];
    let setItems: JsonishNode[] | null = null;
    this.ws();
    if (this.peek() === '}') {
      this.pos++;
      return { type: 'object', entries };
    }
    for (;;) {
      const itemStart = this.pos;
      const { node, bare } = this.keyOrValue(depth);
      this.ws();
      const c = this.peek();
      const arrow = c === '=' && this.peek(1) === '>';
      if ((c === ':' && this.peek(1) !== ':') || arrow) {
        if (setItems) this.fail('Unexpected key/value pair inside a set');
        if (arrow) {
          if (this.strict) this.fail('Expected ":" after the key');
          this.features.add('arrow');
          this.pos += 2;
        } else {
          this.pos++;
        }
        this.ws();
        const value = this.value(depth + 1);
        entries.push({ key: this.keyString(node, itemStart, !arrow), value });
      } else {
        if (this.strict) this.fail('Expected ":" after the key');
        if (entries.length || bare) this.fail('Expected ":" or "=>" after the key');
        this.features.add('pySet');
        (setItems ??= []).push(node);
      }
      this.ws();
      const sep = this.peek();
      if (sep === ',') {
        this.pos++;
        this.ws();
        if (this.peek() === '}') {
          this.trailingComma();
          this.pos++;
          break;
        }
      } else if (sep === '}') {
        this.pos++;
        break;
      } else if (sep === '') {
        this.fail('Unexpected end of input: object opened here is never closed', open);
      } else {
        this.fail(`Expected "," or "}" but found ${describeChar(sep)}`);
      }
    }
    return setItems ? { type: 'array', items: setItems } : { type: 'object', entries };
  }

  /** A key slot also accepts bare identifiers (JSON5 / Ruby `key:`) and Ruby `:sym` keys. */
  private keyOrValue(depth: number): { node: JsonishNode; bare?: string } {
    const c = this.peek();
    if (this.strict) {
      if (c !== '"') this.fail(c === '' ? 'Unexpected end of input: expected a key' : 'Expected a double-quoted key');
      return { node: str(this.string('"', '')) };
    }
    if (isIdentStart(c) && !this.isStringPrefix()) {
      const start = this.pos;
      const name = this.ident();
      this.ws();
      // Python's True/False/None keys go through the value path so they print as true/false/null.
      if (this.peek() === ':' && this.peek(1) !== ':' && !PY_KEYWORDS.has(name)) {
        this.features.add('unquotedKey');
        return { node: str(name), bare: name };
      }
      this.pos = start;
    }
    return { node: this.value(depth + 1) };
  }

  private keyString(node: JsonishNode, at: number, colon: boolean): string {
    switch (node.type) {
      case 'string':
        return node.value;
      case 'number':
        return node.raw;
      case 'boolean':
        return String(node.value);
      case 'null':
        return 'null';
      case 'special':
      case 'wrapper':
        return node.value;
      case 'array':
        // JS computed key: { ["__proto__"]: 1 }
        if (colon && node.items.length === 1 && node.items[0].type === 'string') return node.items[0].value;
        break;
    }
    const text = compact(node);
    this.warn.add(`Non-string key ${text} was converted to a string`, at);
    return text;
  }

  private trailingComma() {
    if (this.strict && !this.opts.trailingCommas) this.fail('Trailing commas are not allowed in strict JSON');
    this.features.add('trailingComma');
  }

  /**
   * Comma-separated values up to `closer`. Items may carry PHP-style `key =>`;
   * the result is an array unless explicit keys make it an associative array.
   */
  private sequence(closer: string, depth: number, open: number, first: JsonishNode[] = []): JsonishNode {
    const items: { key?: string; node: JsonishNode }[] = first.map((node) => ({ node }));
    let keyed = false;
    this.ws();
    if (this.peek() === closer) {
      this.pos++;
      return { type: 'array', items: first };
    }
    for (;;) {
      const itemStart = this.pos;
      const node = this.value(depth + 1);
      this.ws();
      if (this.peek() === '=' && this.peek(1) === '>') {
        if (this.strict) this.fail(`Expected "," or "${closer}"`);
        this.features.add('arrow');
        this.pos += 2;
        this.ws();
        items.push({ key: this.keyString(node, itemStart, false), node: this.value(depth + 1) });
        keyed = true;
      } else {
        items.push({ node });
      }
      this.ws();
      const sep = this.peek();
      if (sep === ',') {
        this.pos++;
        this.ws();
        if (this.peek() === closer) {
          this.trailingComma();
          this.pos++;
          break;
        }
      } else if (sep === closer) {
        this.pos++;
        break;
      } else if (sep === '') {
        this.fail(`Unexpected end of input: "${this.src[open]}" opened here is never closed`, open);
      } else {
        this.fail(`Expected "," or "${closer}" but found ${describeChar(sep)}`);
      }
    }
    if (!keyed) return { type: 'array', items: items.map((i) => i.node) };
    return phpArray(items);
  }

  /** `(` starts a Python tuple, a parenthesised value or a PHP `(object)` cast. */
  private paren(depth: number): JsonishNode {
    const open = this.pos++;
    this.ws();
    if (this.peek() === ')') {
      this.pos++;
      this.features.add('pyTuple');
      return { type: 'array', items: [] };
    }
    const castStart = this.pos;
    if (isIdentStart(this.peek())) {
      const name = this.ident().toLowerCase();
      this.ws();
      if ((name === 'object' || name === 'array') && this.peek() === ')') {
        this.pos++;
        this.ws();
        this.features.add('phpArray');
        const v = this.value(depth + 1);
        if (name === 'object' && v.type === 'array') {
          return { type: 'object', entries: v.items.map((value, i) => ({ key: String(i), value })) };
        }
        return v;
      }
      this.pos = castStart;
    }
    const first = this.value(depth + 1);
    this.ws();
    if (this.peek() === ')') {
      this.pos++;
      return first;
    }
    if (this.peek() !== ',') this.fail(`Expected "," or ")" but found ${describeChar(this.peek())}`);
    this.pos++;
    this.features.add('pyTuple');
    return this.sequence(')', depth, open, [first]);
  }

  private rubySymbol(): JsonishNode {
    const start = this.pos++;
    const c = this.peek();
    this.features.add('rubySymbol');
    if (c === '"' || c === "'") return str(this.string(c, ''));
    if (!isIdentStart(c)) this.fail('Expected a symbol name after ":"', start);
    let name = this.ident();
    // Ruby symbols may end in ? ! or =
    const tail = this.peek();
    if (tail === '?' || tail === '!') {
      name += tail;
      this.pos++;
    }
    return str(name);
  }

  /** Python reprs such as `<class 'int'>` or `<Foo object at 0x7f…>` survive as strings. */
  private angleRepr(): JsonishNode {
    const start = this.pos;
    let depth = 0;
    while (this.pos < this.end) {
      const c = this.src[this.pos++];
      if (c === '<') depth++;
      else if (c === '>' && --depth === 0) {
        this.features.add('pyRepr');
        const text = this.src.slice(start, this.pos);
        this.warn.add(`Object repr ${truncate(text)} kept as a string`, start);
        return str(text);
      } else if (c === '\n') break;
    }
    return this.fail('Unterminated <...> repr', start);
  }

  // ── Identifiers, keywords and constructors ────────────────────────────────

  private ident(): string {
    const start = this.pos;
    this.pos++;
    while (this.pos < this.end && isIdentPart(this.src[this.pos])) this.pos++;
    return this.src.slice(start, this.pos);
  }

  /** Dotted / namespaced path: `datetime.datetime`, `\stdClass::__set_state`, `Binary.createFromBase64`. */
  private path(): string {
    let name = '';
    for (;;) {
      if (this.peek() === '\\') {
        name += '\\';
        this.pos++;
      }
      if (!isIdentStart(this.peek())) this.fail('Expected an identifier');
      name += this.ident();
      if (this.peek() === '.' && isIdentStart(this.peek(1))) {
        name += '.';
        this.pos++;
      } else if (this.peek() === ':' && this.peek(1) === ':') {
        name += '::';
        this.pos += 2;
      } else if (this.peek() === '\\' && isIdentStart(this.peek(1))) {
        continue;
      } else {
        return name;
      }
    }
  }

  private isStringPrefix(): boolean {
    let i = this.pos;
    let n = 0;
    while (n < 2 && i < this.end && /[bBuUrR]/.test(this.src[i])) {
      i++;
      n++;
    }
    return n > 0 && (this.src[i] === "'" || this.src[i] === '"');
  }

  private identValue(depth: number): JsonishNode {
    const start = this.pos;
    if (!this.strict && this.isStringPrefix()) {
      let prefix = '';
      while (this.peek() !== "'" && this.peek() !== '"') prefix += this.src[this.pos++];
      this.features.add('pyStrPrefix');
      const quote = this.peek();
      const value = this.string(quote, prefix.toLowerCase());
      if (prefix.toLowerCase().includes('b')) {
        this.warn.add('Python bytes literal converted to a string (bytes shown as Latin-1 characters)', start);
      }
      return str(value);
    }
    const name = this.path();
    switch (name) {
      case 'true':
        return { type: 'boolean', value: true };
      case 'false':
        return { type: 'boolean', value: false };
      case 'null':
        return NULL;
    }
    if (this.strict) this.fail(`Unexpected identifier "${name}"`, start);
    switch (name) {
      case 'True':
      case 'False':
        this.features.add('pyKeyword');
        return { type: 'boolean', value: name === 'True' };
      case 'None':
        this.features.add('pyKeyword');
        return NULL;
      case 'nil':
        this.features.add('rubyNil');
        return NULL;
      case 'undefined':
      case 'NaN':
      case 'Infinity':
        this.features.add('jsSpecial');
        return { type: 'special', value: name };
      case 'inf':
      case 'nan':
        this.features.add('pyFloatSpecial');
        return { type: 'special', value: name === 'inf' ? 'Infinity' : 'NaN' };
    }
    const lower = name.toLowerCase();
    if (lower === 'true' || lower === 'false' || lower === 'null') {
      this.features.add('phpKeyword');
      return lower === 'null' ? NULL : { type: 'boolean', value: lower === 'true' };
    }
    if (name === 'new') {
      this.ws();
      const ctor = this.path();
      this.ws();
      if (this.peek() !== '(') this.fail(`Expected "(" after "new ${ctor}"`);
      return this.call(`new ${ctor}`, start, depth);
    }
    if (/(^|\.)timezone\.utc$|\.UTC$/.test(name)) return str('Z');
    const afterName = this.pos;
    this.ws();
    if (this.peek() === '(') return this.call(name, start, depth);
    this.pos = afterName;
    if (name.includes('::')) {
      this.features.add('phpArray');
      this.warn.add(`PHP constant ${name} kept as a string`, start);
      return str(name.replace(/^\\/, ''));
    }
    return this.fail(`Unexpected identifier "${name}"`, start);
  }

  private call(name: string, start: number, depth: number): JsonishNode {
    const open = this.pos++;
    if (name.toLowerCase() === 'array') {
      this.features.add('phpArray');
      return this.sequence(')', depth, open);
    }
    const args: Arg[] = [];
    this.ws();
    while (this.peek() !== ')') {
      if (this.pos >= this.end) this.fail(`Unexpected end of input: "${name}(" is never closed`, open);
      let argName: string | undefined;
      if (isIdentStart(this.peek())) {
        const save = this.pos;
        const id = this.ident();
        this.ws();
        if (this.peek() === '=' && this.peek(1) !== '=' && this.peek(1) !== '>') {
          argName = id;
          this.pos++;
          this.ws();
        } else {
          this.pos = save;
        }
      }
      args.push({ name: argName, node: this.value(depth + 1) });
      this.ws();
      if (this.peek() === ',') {
        this.pos++;
        this.ws();
      } else if (this.peek() !== ')') {
        this.fail(`Expected "," or ")" in ${name}(...) but found ${describeChar(this.peek())}`);
      }
    }
    this.pos++;
    return this.construct(name, args, start);
  }

  private construct(fullName: string, args: Arg[], start: number): JsonishNode {
    const name = fullName.startsWith('new ') ? fullName : fullName.slice(fullName.lastIndexOf('.') + 1).replace(/^.*::/, '');
    const positional = args.filter((a) => !a.name).map((a) => a.node);
    const kw = (k: string) => args.find((a) => a.name === k)?.node;
    const a0 = positional[0];
    const text = (n: JsonishNode | undefined) =>
      n?.type === 'string' ? n.value : n?.type === 'number' ? n.raw : n?.type === 'wrapper' ? n.value : '';
    const wrap = (kind: WrapperKind, value: string, extra?: Record<string, string>): JsonishNode => ({
      type: 'wrapper', kind, value, ...(extra ? { extra } : {}),
    });

    if (fullName.endsWith('__set_state') && a0) {
      this.features.add('phpArray');
      return a0;
    }
    if (MONGO_CTORS.has(name) || fullName === 'Binary.createFromBase64') {
      this.features.add('mongoCtor');
      switch (name) {
        case 'ObjectId':
        case 'ObjectID':
          return wrap('objectid', text(a0));
        case 'ISODate':
        case 'Date':
        case 'new Date':
          if (a0?.type === 'number') return wrap('datetime', new Date(Number(a0.raw)).toISOString());
          if (!a0) this.warn.add(`${fullName}() without arguments has no fixed value; kept as an empty string`, start);
          return wrap('datetime', text(a0));
        case 'NumberLong':
        case 'Long':
          return wrap('long', normalizeInt(text(a0)) ?? this.fail(`Invalid number in ${fullName}()`, start));
        case 'NumberInt':
        case 'Int32':
          return wrap('int', normalizeInt(text(a0)) ?? this.fail(`Invalid number in ${fullName}()`, start));
        case 'NumberDecimal':
        case 'Decimal128':
          return wrap('decimal', text(a0));
        case 'Timestamp': {
          if (a0?.type === 'object') {
            const t = a0.entries.find((e) => e.key === 't')?.value;
            const i = a0.entries.find((e) => e.key === 'i')?.value;
            return wrap('timestamp', `${text(t)},${text(i)}`, { t: text(t), i: text(i) });
          }
          return wrap('timestamp', `${text(a0)},${text(positional[1])}`, { t: text(a0), i: text(positional[1]) });
        }
        case 'BinData':
          return wrap('binary', text(positional[1]), { subType: text(a0) });
        case 'Binary':
        case 'createFromBase64':
          return wrap('binary', text(a0), { subType: text(positional[1]) || '0' });
        case 'MinKey':
        case 'MaxKey':
          return { type: 'object', entries: [{ key: `$${name[0].toLowerCase()}${name.slice(1)}`, value: num('1') }] };
        case 'DBRef':
          return {
            type: 'object',
            entries: [
              { key: '$ref', value: a0 ?? NULL },
              { key: '$id', value: positional[1] ?? NULL },
            ],
          };
      }
    }
    if (name === 'UUID') {
      // Mongo shell and Python both print UUID("..."); the feature is shared.
      this.features.add(fullName.startsWith('uuid.') ? 'pyCtor' : 'mongoCtor');
      return wrap('uuid', text(a0));
    }
    if (PY_CTORS.has(name)) {
      this.features.add('pyCtor');
      switch (name) {
        case 'Decimal':
          return wrap('decimal', text(a0));
        case 'datetime':
          return wrap('datetime', pyDatetime(positional, kw('tzinfo')));
        case 'date':
          return wrap('date', `${pad(text(positional[0]), 4)}-${pad(text(positional[1]), 2)}-${pad(text(positional[2]), 2)}`);
        case 'time':
          return str(pyTime(positional));
        case 'timedelta': {
          const seconds =
            Number(text(kw('days') ?? positional[0]) || 0) * 86400 +
            Number(text(kw('seconds') ?? positional[1]) || 0) +
            Number(text(kw('microseconds') ?? positional[2]) || 0) / 1e6 +
            Number(text(kw('minutes')) || 0) * 60 +
            Number(text(kw('hours')) || 0) * 3600;
          this.warn.add('timedelta converted to a number of seconds', start);
          return num(String(seconds));
        }
        case 'tzutc':
          // dateutil's tzutc(), which boto3 prints inside datetime(..., tzinfo=tzutc()).
          return str('Z');
        case 'timezone': {
          const off = a0?.type === 'number' ? Number(a0.raw) : 0;
          return str(off === 0 ? 'Z' : offsetText(off));
        }
        case 'float': {
          const v = text(a0).toLowerCase().replace(/^\+/, '');
          if (v === 'inf' || v === 'infinity') return { type: 'special', value: 'Infinity' };
          if (v === '-inf' || v === '-infinity') return { type: 'special', value: '-Infinity' };
          if (v === 'nan') return { type: 'special', value: 'NaN' };
          return normalizeNumberText(v) ? num(normalizeNumberText(v)!) : this.fail(`Unsupported float(${text(a0)})`, start);
        }
        case 'OrderedDict':
        case 'dict':
        case 'Counter':
          if (!a0) return { type: 'object', entries: args.filter((a) => a.name).map((a) => ({ key: a.name!, value: a.node })) };
          return pairsToObject(a0, (msg) => this.fail(msg, start));
        case 'defaultdict':
          return positional[1] ?? { type: 'object', entries: [] };
        default:
          // set / frozenset / tuple / list / deque
          return a0 ?? { type: 'array', items: [] };
      }
    }
    const raw = this.src.slice(start, this.pos);
    this.warn.add(`Unknown constructor ${truncate(raw)} kept as a string`, start);
    return str(raw);
  }

  // ── Strings ───────────────────────────────────────────────────────────────

  /** Reads a quoted string at `this.pos`. `prefix` holds Python flags such as `r` or `b`. */
  private string(quote: string, prefix: string): string {
    const open = this.pos++;
    if (quote === "'") this.features.add('singleQuote');
    const raw = prefix.includes('r');
    const bytes = prefix.includes('b');
    const mode: EscapeMode = this.opts.escapes;
    const singleQuotedLiteral = quote === "'" && (mode === 'php' || mode === 'ruby');
    const { src, end } = this;
    let out = '';
    let chunk = this.pos;
    while (this.pos < end) {
      const c = src.charCodeAt(this.pos);
      if (c === quote.charCodeAt(0)) {
        out += src.slice(chunk, this.pos);
        this.pos++;
        return out;
      }
      if (c === 92 /* \ */) {
        out += src.slice(chunk, this.pos);
        if (raw) {
          out += src.slice(this.pos, this.pos + 2);
          this.pos += 2;
        } else if (singleQuotedLiteral) {
          const n = src[this.pos + 1];
          out += n === '\\' || n === "'" ? n : '\\' + (n ?? '');
          this.pos += 2;
        } else {
          out += this.escape(mode, bytes);
        }
        chunk = this.pos;
        continue;
      }
      if (c < 0x20 && this.strict) {
        this.fail(c === 10 ? 'Unescaped newline in string' : `Unescaped control character U+${hex4(c)} in string`);
      }
      this.pos++;
    }
    return this.fail(`Unterminated string starting here`, open);
  }

  private escape(mode: EscapeMode, bytes: boolean): string {
    const at = this.pos;
    const n = this.src[this.pos + 1];
    this.pos += 2;
    if (n === undefined) this.fail('Unterminated escape sequence', at);
    switch (n) {
      case '"':
      case '\\':
      case '/':
        return n;
      case 'b':
        return '\b';
      case 'f':
        return '\f';
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case 'u':
        if (bytes) return '\\u';
        if (this.peek() === '{' && mode !== 'json' && mode !== 'python') return this.braceCodePoints(at, mode === 'ruby');
        return String.fromCharCode(this.hexDigits(4, 4, at));
    }
    if (mode === 'json') this.fail(`Invalid escape sequence "\\${n}"`, at);
    switch (n) {
      case "'":
        return "'";
      case 'v':
        return '\v';
      case '\n':
        return '';
      case '\r':
        if (this.peek() === '\n') this.pos++;
        return '';
      case 'x':
        return String.fromCharCode(this.hexDigits(mode === 'js' || mode === 'python' ? 2 : 1, 2, at));
      case 'a':
        if (mode === 'python' || mode === 'ruby') return '\x07';
        break;
      case 'e':
        if (mode === 'ruby' || mode === 'php') return '\x1b';
        break;
      case 's':
        if (mode === 'ruby') return ' ';
        break;
      case '#':
        if (mode === 'ruby') return '#';
        break;
      case '$':
        if (mode === 'php') return '$';
        break;
      case 'U':
        if (mode === 'python' && !bytes) return String.fromCodePoint(this.hexDigits(8, 8, at));
        break;
      case 'N':
        if (mode === 'python') {
          this.warn.add('Python \\N{...} escape kept verbatim', at);
          return '\\N';
        }
        break;
    }
    if (n >= '0' && n <= '7') {
      if (mode === 'js' && n === '0' && !(this.peek() >= '0' && this.peek() <= '9')) return '\0';
      let code = n.charCodeAt(0) - 48;
      for (let k = 0; k < 2 && this.peek() >= '0' && this.peek() <= '7'; k++) {
        code = code * 8 + (this.src.charCodeAt(this.pos++) - 48);
      }
      return String.fromCharCode(code);
    }
    // JS and Ruby drop the backslash from unknown escapes; Python and PHP keep it.
    return mode === 'js' || mode === 'ruby' ? n : '\\' + n;
  }

  private hexDigits(min: number, max: number, at: number): number {
    let value = 0;
    let count = 0;
    while (count < max && /[0-9a-fA-F]/.test(this.peek())) {
      value = value * 16 + parseInt(this.src[this.pos++], 16);
      count++;
    }
    if (count < min) this.fail('Invalid hex escape sequence', at);
    return value;
  }

  /** `\u{1F600}` (JS, PHP) or Ruby's `\u{41 42}`. */
  private braceCodePoints(at: number, multiple: boolean): string {
    this.pos++;
    let out = '';
    for (;;) {
      while (multiple && this.peek() === ' ') this.pos++;
      const cp = this.hexDigits(1, 6, at);
      if (cp > 0x10ffff) this.fail('Code point out of range', at);
      out += String.fromCodePoint(cp);
      if (this.peek() === '}') {
        this.pos++;
        return out;
      }
      if (!multiple || this.peek() !== ' ') this.fail('Invalid \\u{...} escape', at);
    }
  }

  // ── Numbers ───────────────────────────────────────────────────────────────

  private number(): JsonishNode {
    const start = this.pos;
    let sign = '';
    if (this.peek() === '-' || this.peek() === '+') {
      if (this.peek() === '+' && this.strict) this.fail('Numbers cannot start with "+" in strict JSON');
      sign = this.src[this.pos++];
      if (sign === '+') this.features.add('jsNumber');
    }
    if (isIdentStart(this.peek())) {
      const word = this.ident();
      if (!this.strict) {
        if (word === 'Infinity' || word === 'inf') {
          this.features.add(word === 'inf' ? 'pyFloatSpecial' : 'jsSpecial');
          return { type: 'special', value: sign === '-' ? '-Infinity' : 'Infinity' };
        }
        if (word === 'NaN' || word === 'nan') {
          this.features.add(word === 'nan' ? 'pyFloatSpecial' : 'jsSpecial');
          return { type: 'special', value: 'NaN' };
        }
      }
      this.fail(`Invalid number "${sign}${word}"`, start);
    }
    const digitsStart = this.pos;
    if (this.peek() === '0' && /[xXoObB]/.test(this.peek(1))) {
      if (this.strict) this.fail('Hexadecimal, octal and binary numbers are not allowed in strict JSON', start);
      const radix = { x: 16, o: 8, b: 2 }[this.peek(1).toLowerCase() as 'x' | 'o' | 'b'];
      this.pos += 2;
      const bodyStart = this.pos;
      while (isIdentPart(this.peek())) this.pos++;
      const body = this.src.slice(bodyStart, this.pos).replace(/_/g, '').replace(/n$/, '');
      const prefix = radix === 16 ? '0x' : radix === 8 ? '0o' : '0b';
      if (!body || !(radix === 16 ? /^[0-9a-f]+$/i : radix === 8 ? /^[0-7]+$/ : /^[01]+$/).test(body)) {
        this.fail('Invalid number', start);
      }
      this.features.add('jsNumber');
      const value = BigInt(prefix + body).toString();
      return num(sign === '-' && value !== '0' ? '-' + value : value);
    }
    const intStart = this.pos;
    while (/[0-9_]/.test(this.peek())) this.pos++;
    const intPart = this.src.slice(intStart, this.pos);
    let frac: string | null = null;
    if (this.peek() === '.') {
      this.pos++;
      const fracStart = this.pos;
      while (/[0-9_]/.test(this.peek())) this.pos++;
      frac = this.src.slice(fracStart, this.pos);
    }
    let exp = '';
    if (this.peek() === 'e' || this.peek() === 'E') {
      const expStart = this.pos++;
      if (this.peek() === '+' || this.peek() === '-') this.pos++;
      const expDigits = this.pos;
      while (/[0-9]/.test(this.peek())) this.pos++;
      if (this.pos === expDigits) this.fail('Invalid number: exponent has no digits', start);
      exp = this.src.slice(expStart, this.pos);
    }
    const text = this.src.slice(digitsStart, this.pos);
    if (!/[0-9]/.test(intPart + (frac ?? ''))) this.fail('Invalid number', start);
    if (this.strict) {
      if (!/^(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/.test(text)) this.fail(`Invalid number "${sign}${text}"`, start);
      if (isIdentPart(this.peek())) this.fail(`Invalid number "${sign}${text}${this.peek()}"`, start);
      return num(sign + text);
    }
    // BigInt `123n`, Python 2 longs `5L`; complex numbers are rejected.
    const suffix = this.peek();
    if ((suffix === 'n' || suffix === 'L' || suffix === 'l') && !isIdentPart(this.peek(1))) {
      this.features.add('jsNumber');
      this.pos++;
    }
    if (isIdentPart(this.peek())) this.fail(`Invalid number "${this.src.slice(start, this.pos + 1)}"`, start);
    let int = intPart.replace(/_/g, '');
    if (/^0[0-9]/.test(int)) {
      this.warn.add(`Leading zeros removed from ${sign}${text}`, start);
    }
    int = int.replace(/^0+(?=[0-9])/, '') || '0';
    const f = frac?.replace(/_/g, '') ?? '';
    if (frac !== null && (frac === '' || intPart === '')) this.features.add('jsNumber');
    return num((sign === '-' ? '-' : '') + int + (f ? '.' + f : '') + exp);
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const PY_KEYWORDS = new Set(['True', 'False', 'None']);

function hex4(c: number) {
  return c.toString(16).toUpperCase().padStart(4, '0');
}

function truncate(s: string, n = 40) {
  return s.length > n ? s.slice(0, n) + '…' : s;
}

function pad(s: string, n: number) {
  return s.padStart(n, '0');
}

function offsetText(seconds: number) {
  const sign = seconds < 0 ? '-' : '+';
  const abs = Math.abs(seconds);
  return `${sign}${pad(String(Math.floor(abs / 3600)), 2)}:${pad(String(Math.floor((abs % 3600) / 60)), 2)}`;
}

function nodeText(n: JsonishNode | undefined): string {
  if (!n) return '';
  if (n.type === 'number') return n.raw;
  if (n.type === 'string' || n.type === 'wrapper') return n.value;
  return '';
}

function pyTime(p: JsonishNode[]): string {
  const [h, m, s, us] = p.map(nodeText);
  let out = `${pad(h || '0', 2)}:${pad(m || '0', 2)}:${pad(s || '0', 2)}`;
  if (us && us !== '0') out += '.' + pad(us, 6);
  return out;
}

function pyDatetime(p: JsonishNode[], tz: JsonishNode | undefined): string {
  const [y, mo, d] = p.map(nodeText);
  let out = `${pad(y, 4)}-${pad(mo, 2)}-${pad(d, 2)}T${pyTime(p.slice(3))}`;
  if (tz?.type === 'string' && (tz.value === 'Z' || /^[+-]\d\d:\d\d$/.test(tz.value) || tz.value === '<UTC>')) {
    out += tz.value === '<UTC>' ? 'Z' : tz.value;
  }
  return out;
}

/** Integer text from NumberLong(5) / NumberLong("5"). */
function normalizeInt(text: string): string | null {
  const t = text.trim();
  return /^-?[0-9]+$/.test(t) ? t.replace(/^(-?)0+(?=[0-9])/, '$1') : null;
}

/** Strict JSON number text for a Python/JS float string, or null. */
export function normalizeNumberText(text: string): string | null {
  const m = /^([+-]?)([0-9]*)(?:\.([0-9]*))?([eE][+-]?[0-9]+)?$/.exec(text.trim());
  if (!m || !(m[2] || m[3])) return null;
  const int = m[2].replace(/^0+(?=[0-9])/, '') || '0';
  return (m[1] === '-' ? '-' : '') + int + (m[3] ? '.' + m[3] : '') + (m[4] ?? '');
}

/** OrderedDict([('a', 1)]) or dict({'a': 1}). */
function pairsToObject(arg: JsonishNode, fail: (m: string) => never): JsonishNode {
  if (arg.type === 'object') return arg;
  if (arg.type !== 'array') return fail('Expected a list of (key, value) pairs');
  const entries: ObjectEntry[] = arg.items.map((pair) => {
    if (pair.type !== 'array' || pair.items.length !== 2) return fail('Expected a list of (key, value) pairs');
    const k = pair.items[0];
    return { key: k.type === 'string' ? k.value : compact(k), value: pair.items[1] };
  });
  return { type: 'object', entries };
}

/** PHP arrays with keys 0..n-1 in order are lists; anything else is an object. */
function phpArray(items: { key?: string; node: JsonishNode }[]): JsonishNode {
  let next = 0;
  let isList = true;
  const entries: ObjectEntry[] = items.map((item, i) => {
    let key = item.key;
    if (key === undefined) {
      key = String(next);
    }
    if (/^(0|-?[1-9][0-9]*)$/.test(key)) {
      const n = Number(key);
      if (n >= next) next = n + 1;
    }
    if (key !== String(i)) isList = false;
    return { key, value: item.node };
  });
  return isList ? { type: 'array', items: entries.map((e) => e.value) } : { type: 'object', entries };
}

/** Compact JSON text of a node, used for non-string keys. */
export function compact(node: JsonishNode): string {
  switch (node.type) {
    case 'object':
      return '{' + node.entries.map((e) => JSON.stringify(e.key) + ':' + compact(e.value)).join(',') + '}';
    case 'array':
      return '[' + node.items.map(compact).join(',') + ']';
    case 'string':
      return JSON.stringify(node.value);
    case 'number':
      return node.raw;
    case 'boolean':
      return String(node.value);
    case 'null':
      return 'null';
    case 'special':
      return node.value;
    case 'wrapper':
      return JSON.stringify(node.value);
  }
}
