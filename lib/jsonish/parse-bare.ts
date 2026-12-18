/**
 * Parsers for unquoted, lossy object dumps:
 *  - Java `Map.toString()`            {name=Bob, tags=[a, b], nested={x=1}}
 *  - Java / Lombok / Kotlin / records  User(name=Bob), User{name='Bob'}, User[name=Bob]
 *  - Go `%v` / `%+v`                  map[age:3 name:Bob], {Name:Bob Age:3}, &{...}
 *
 * Values carry no quotes, so a value runs to the next separator at the same
 * nesting depth. When a separator might belong to the value itself we keep
 * going and record a warning instead of failing. Every lookahead scans text that
 * is consumed right after, so the parser stays linear.
 */
import type { JsonishNode, ObjectEntry } from './ast';
import { NULL, num, str } from './ast';
import { JsonishError, WarningSink } from './errors';
import { JSON_NUMBER, MAX_DEPTH, describeChar, isIdentPart, isIdentStart } from './text';

export interface BareOptions {
  inferTypes: boolean;
}

const OPENERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

abstract class BareParser {
  pos = 0;
  /** True once a `Type(...)` / `Type{...}` object has been seen. */
  sawNamedObject = false;

  constructor(
    protected readonly src: string,
    protected readonly opts: BareOptions,
    protected readonly warn: WarningSink,
  ) {}

  protected fail(reason: string, at = this.pos): never {
    throw new JsonishError(reason, this.src, at);
  }

  protected peek(offset = 0): string {
    return this.src[this.pos + offset] ?? '';
  }

  protected ws() {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos++;
  }

  protected spaces() {
    while (this.peek() === ' ' || this.peek() === '\t') this.pos++;
  }

  parseDocument(): JsonishNode {
    this.ws();
    if (this.pos >= this.src.length) this.fail('Unexpected end of input: expected a value');
    const node = this.top();
    this.ws();
    if (this.pos < this.src.length) this.fail(`Unexpected ${describeChar(this.peek())} after the end of the value`);
    return node;
  }

  protected abstract top(): JsonishNode;

  protected infer(text: string, extraNulls: string[] = []): JsonishNode {
    if (!this.opts.inferTypes) return str(text);
    if (text === 'null' || extraNulls.includes(text)) return NULL;
    if (text === 'true' || text === 'false') return { type: 'boolean', value: text === 'true' };
    if (JSON_NUMBER.test(text)) return num(text);
    return str(text);
  }

  protected checkDepth(depth: number) {
    if (depth > MAX_DEPTH) this.fail(`Nesting deeper than ${MAX_DEPTH} levels`);
  }
}

// ── Java ────────────────────────────────────────────────────────────────────

export class JavaParser extends BareParser {
  /** Last offset of a quote char that could close a quoted value, per quote char. */
  private lastCloser: Record<string, number> = {};

  protected top(): JsonishNode {
    return this.value(null, false, 0);
  }

  /**
   * @param close  closing char of the enclosing container, or null at top level
   * @param keyed  whether the enclosing container holds key=value pairs
   */
  private value(close: string | null, keyed: boolean, depth: number): JsonishNode {
    this.checkDepth(depth);
    this.spaces();
    const c = this.peek();
    if (c === '{') return this.pairs('}', depth);
    if (c === '[') {
      const ref = this.jvmArrayRef();
      if (!ref) return this.list(depth);
      // Skip the identity string's "[" so it does not count as an open bracket.
      const start = this.pos;
      this.pos += ref;
      return this.bare(close, keyed, start);
    }
    if (c === "'" || c === '"') {
      const quoted = this.quoted(c);
      if (quoted !== null) return str(quoted);
    }
    if (isIdentStart(c)) {
      const named = this.namedObject(depth);
      if (named) return named;
    }
    return this.bare(close, keyed);
  }

  /** `[I@1b6d3586` and `[Ljava.lang.String;@…` are identity strings, not lists. Returns their length or 0. */
  private jvmArrayRef(): number {
    return /^\[+([BCDFIJSZ]|L[\w.$]+;)@[0-9a-f]+/.exec(this.src.slice(this.pos, this.pos + 200))?.[0].length ?? 0;
  }

  /** `Type(` / `Type{` / `Type[` followed by `key=` or an immediate close. */
  private namedObject(depth: number): JsonishNode | null {
    const start = this.pos;
    let i = this.pos;
    while (i < this.src.length && (isIdentPart(this.src[i]) || this.src[i] === '.' || this.src[i] === '$')) i++;
    const open = this.src[i];
    const close = OPENERS[open];
    if (!close) return null;
    let j = i + 1;
    while (j < this.src.length && /\s/.test(this.src[j])) j++;
    if (this.src[j] !== close) {
      if (!isIdentStart(this.src[j])) return null;
      while (j < this.src.length && isIdentPart(this.src[j])) j++;
      if (this.src[j] !== '=') return null;
    }
    this.sawNamedObject = true;
    this.pos = i;
    const node = this.pairs(close, depth);
    if (node.type !== 'object') this.fail('Expected key=value pairs', start);
    return node;
  }

  /** `{k=v, ...}` or the body of `Type(k=v, ...)`; `this.pos` is on the opener. */
  private pairs(close: string, depth: number): JsonishNode {
    const open = this.pos++;
    const entries: ObjectEntry[] = [];
    this.ws();
    if (this.peek() === close) {
      this.pos++;
      return { type: 'object', entries };
    }
    for (;;) {
      this.ws();
      const keyStart = this.pos;
      while (this.pos < this.src.length && !'=,{}[]()'.includes(this.src[this.pos])) this.pos++;
      if (this.peek() !== '=') {
        if (this.pos >= this.src.length) this.fail(`Unexpected end of input: "${this.src[open]}" opened here is never closed`, open);
        this.fail(`Expected "=" after the key but found ${describeChar(this.peek())}`);
      }
      const key = this.src.slice(keyStart, this.pos).trim();
      this.pos++;
      entries.push({ key, value: this.value(close, true, depth + 1) });
      this.spaces();
      const sep = this.peek();
      if (sep === ',') {
        this.pos++;
      } else if (sep === close) {
        this.pos++;
        return { type: 'object', entries };
      } else if (sep === '') {
        this.fail(`Unexpected end of input: "${this.src[open]}" opened here is never closed`, open);
      } else {
        this.fail(`Expected "," or "${close}" but found ${describeChar(sep)}`);
      }
    }
  }

  private list(depth: number): JsonishNode {
    const open = this.pos++;
    const items: JsonishNode[] = [];
    this.ws();
    if (this.peek() === ']') {
      this.pos++;
      return { type: 'array', items };
    }
    for (;;) {
      items.push(this.value(']', false, depth + 1));
      this.spaces();
      const sep = this.peek();
      if (sep === ',') {
        this.pos++;
      } else if (sep === ']') {
        this.pos++;
        return { type: 'array', items };
      } else if (sep === '') {
        this.fail('Unexpected end of input: "[" opened here is never closed', open);
      } else {
        this.fail(`Expected "," or "]" but found ${describeChar(sep)}`);
      }
    }
  }

  /**
   * IntelliJ-style `name='Bob'`. Java toString does not escape, so the closing
   * quote is the first one followed by `,` or a closer. Returns null when there
   * is no such quote, and the value is then read as bare text.
   */
  private quoted(q: string): string | null {
    if (this.lastCloser[q] === undefined) {
      this.lastCloser[q] = -1;
      for (let i = this.src.length - 1; i >= 0; i--) {
        if (this.src[i] === q && this.closesValue(i + 1)) {
          this.lastCloser[q] = i;
          break;
        }
      }
    }
    const last = this.lastCloser[q];
    if (last <= this.pos) return null;
    // Stops at `last` at the latest, since it uses the same test as the backward scan.
    let i = this.pos + 1;
    while (i < last && !(this.src[i] === q && this.closesValue(i + 1))) i++;
    const value = this.src.slice(this.pos + 1, i);
    this.pos = i + 1;
    return value;
  }

  private closesValue(i: number): boolean {
    while (this.src[i] === ' ' || this.src[i] === '\t') i++;
    const c = this.src[i];
    return c === undefined || c === ',' || c === '\n' || c === '\r' || c === ')' || c === '}' || c === ']';
  }

  /** Unquoted text up to `,` or `close` at depth 0, joining commas that cannot start a new key. */
  private bare(close: string | null, keyed: boolean, start = this.pos): JsonishNode {
    let depth = 0;
    let joined = false;
    while (this.pos < this.src.length) {
      const c = this.src[this.pos];
      if (OPENERS[c]) {
        depth++;
      } else if (c === ')' || c === ']' || c === '}') {
        if (depth === 0) {
          if (close === null) this.fail(`Unexpected "${c}"`);
          break;
        }
        depth--;
      } else if (c === ',' && depth === 0) {
        if (close === null) break;
        if (!keyed || this.keyFollows(this.pos + 1)) break;
        joined = true;
      }
      this.pos++;
    }
    const text = this.src.slice(start, this.pos).trim();
    if (joined) {
      this.warn.add(`Ambiguous value "${truncate(text)}" contains ", "; kept as one value`, start);
    } else if (keyed && text.includes('=')) {
      this.warn.add(`Ambiguous value "${truncate(text)}" contains "="; kept as one value`, start);
    }
    return this.infer(text);
  }

  /** After a comma: does `key=` follow before any other separator? */
  private keyFollows(i: number): boolean {
    while (this.src[i] === ' ' || this.src[i] === '\n' || this.src[i] === '\r' || this.src[i] === '\t') i++;
    const start = i;
    while (i < this.src.length && !'=,{}[]()\n'.includes(this.src[i])) i++;
    return this.src[i] === '=' && i > start;
  }
}

// ── Go ──────────────────────────────────────────────────────────────────────

type GoContext = 'struct' | 'map' | 'slice' | 'top';

export class GoParser extends BareParser {
  private warnedPositional = false;

  protected top(): JsonishNode {
    return this.value('top', 0);
  }

  private value(ctx: GoContext, depth: number): JsonishNode {
    this.checkDepth(depth);
    if (this.peek() === '&' && this.peek(1) === '{') this.pos++;
    const c = this.peek();
    if (c === '{') return this.struct(depth);
    if (c === '[') return this.slice(depth);
    if (this.src.startsWith('map[', this.pos)) return this.map(depth);
    if (ctx === 'struct' || ctx === 'map') {
      // `{Name: Age:3}` means Name is empty; `{name: Bob}` (YAML-ish) just has a space.
      let j = this.pos;
      while (j < this.src.length && /\s/.test(this.src[j])) j++;
      const next = this.src[j];
      if (next === undefined || next === '}' || next === ']') return this.infer('');
      if (j > this.pos) {
        if (ctx === 'struct' ? this.structKeyAt(j) : this.mapKeyEnd(j) >= 0) return this.infer('');
        this.pos = j;
        return this.value(ctx, depth);
      }
    }
    if (this.src.startsWith('<nil>', this.pos) && this.endsToken(this.pos + 5, ctx)) {
      this.pos += 5;
      return NULL;
    }
    return this.bare(ctx);
  }

  private endsToken(i: number, ctx: GoContext): boolean {
    const c = this.src[i];
    return c === undefined || /\s/.test(c) || (ctx !== 'top' && (c === '}' || c === ']'));
  }

  private struct(depth: number): JsonishNode {
    const open = this.pos++;
    this.ws();
    if (this.peek() === '}') {
      this.pos++;
      return { type: 'object', entries: [] };
    }
    if (!this.structKeyAt(this.pos)) {
      if (!this.warnedPositional) {
        this.warnedPositional = true;
        this.warn.add('Go %v struct without field names converted to an array; print with %+v to keep field names', open);
      }
      return this.items('}', 'slice', depth, open);
    }
    const entries: ObjectEntry[] = [];
    for (;;) {
      this.ws();
      if (this.peek() === '}') {
        this.pos++;
        return { type: 'object', entries };
      }
      if (this.pos >= this.src.length) this.fail('Unexpected end of input: "{" opened here is never closed', open);
      const keyStart = this.pos;
      if (!this.structKeyAt(this.pos)) this.fail(`Expected a field name followed by ":" but found ${describeChar(this.peek())}`);
      while (this.peek() !== ':') this.pos++;
      const key = this.src.slice(keyStart, this.pos);
      this.pos++;
      entries.push({ key, value: this.value('struct', depth + 1) });
    }
  }

  private map(depth: number): JsonishNode {
    const open = this.pos;
    this.pos += 4;
    const entries: ObjectEntry[] = [];
    for (;;) {
      this.ws();
      if (this.peek() === ']') {
        this.pos++;
        return { type: 'object', entries };
      }
      if (this.pos >= this.src.length) this.fail('Unexpected end of input: "map[" opened here is never closed', open);
      const keyStart = this.pos;
      const keyEnd = this.mapKeyEnd(this.pos);
      if (keyEnd < 0) this.fail(`Expected "key:value" in map but found ${describeChar(this.peek())}`);
      const key = this.src.slice(keyStart, keyEnd);
      this.pos = keyEnd + 1;
      entries.push({ key, value: this.value('map', depth + 1) });
    }
  }

  private slice(depth: number): JsonishNode {
    const open = this.pos++;
    return this.items(']', 'slice', depth, open);
  }

  /** Whitespace-separated items up to `close`; `this.pos` is just past the opener. */
  private items(close: string, ctx: GoContext, depth: number, open: number): JsonishNode {
    const items: JsonishNode[] = [];
    for (;;) {
      this.ws();
      if (this.peek() === close) {
        this.pos++;
        return { type: 'array', items };
      }
      if (this.pos >= this.src.length) this.fail(`Unexpected end of input: "${this.src[open]}" opened here is never closed`, open);
      items.push(this.value(ctx, depth + 1));
    }
  }

  /** `Name:` where Name is a Go identifier. */
  private structKeyAt(i: number): boolean {
    if (!isIdentStart(this.src[i])) return false;
    while (isIdentPart(this.src[i])) i++;
    return this.src[i] === ':';
  }

  /** Map keys are any text without spaces up to the first `:`; returns the colon offset or -1. */
  private mapKeyEnd(i: number): number {
    const start = i;
    while (i < this.src.length && !/[\s:[\]{}]/.test(this.src[i])) i++;
    return this.src[i] === ':' && i > start ? i : -1;
  }

  /**
   * Text up to whitespace or a closer at depth 0. In structs and maps, words that
   * do not look like the next `key:` are joined into the value with a warning.
   */
  private bare(ctx: GoContext): JsonishNode {
    const start = this.pos;
    let depth = 0;
    let joined = false;
    while (this.pos < this.src.length) {
      const c = this.src[this.pos];
      if (c === '(' || c === '[' || c === '{') {
        depth++;
      } else if (c === ')' || c === ']' || c === '}') {
        if (depth === 0) {
          if (ctx === 'top') this.fail(`Unexpected "${c}"`);
          break;
        }
        depth--;
      } else if (depth === 0 && /\s/.test(c)) {
        if (ctx === 'slice' || ctx === 'top') break;
        let j = this.pos;
        while (j < this.src.length && /\s/.test(this.src[j])) j++;
        const next = this.src[j];
        if (next === undefined || next === '}' || next === ']') break;
        if (ctx === 'struct' ? this.structKeyAt(j) : this.mapKeyEnd(j) >= 0) break;
        joined = true;
        this.pos = j;
        continue;
      }
      this.pos++;
    }
    const text = this.src.slice(start, this.pos);
    if (joined) this.warn.add(`Ambiguous value "${truncate(text)}" contains spaces; kept as one value`, start);
    return this.infer(text, ['<nil>']);
  }
}

function truncate(s: string, n = 40) {
  const one = s.replace(/\s+/g, ' ');
  return one.length > n ? one.slice(0, n) + '…' : one;
}
