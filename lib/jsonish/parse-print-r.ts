/**
 * PHP `print_r` output:
 *
 *   Array
 *   (
 *       [a] => 1
 *       [b] => Array
 *           (
 *               [0] => x
 *           )
 *
 *   )
 *
 * Scalars run to the end of the line, and print_r prints true as "1" and
 * false / null as "", so types are inferred the same way as other lossy dumps.
 */
import type { JsonishNode, ObjectEntry } from './ast';
import { NULL, num, str } from './ast';
import { JsonishError, WarningSink } from './errors';
import { JSON_NUMBER, MAX_DEPTH } from './text';

export const PRINT_R_START = /^(Array|[A-Za-z_\\][\w\\]* Object)\s*\(/;

export class PrintRParser {
  private pos = 0;

  constructor(
    private readonly src: string,
    private readonly opts: { inferTypes: boolean },
    private readonly warn: WarningSink,
  ) {}

  private fail(reason: string, at = this.pos): never {
    throw new JsonishError(reason, this.src, at);
  }

  parseDocument(): JsonishNode {
    this.skipWs();
    const node = this.container(0);
    this.skipWs();
    if (this.pos < this.src.length) this.fail('Unexpected text after the closing ")"');
    return node;
  }

  private skipWs() {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos++;
  }

  private lineEnd(from: number): number {
    const nl = this.src.indexOf('\n', from);
    return nl === -1 ? this.src.length : nl;
  }

  /** `Array (` or `Foo Object (` at this.pos, up to the matching `)` line. */
  private container(depth: number): JsonishNode {
    if (depth > MAX_DEPTH) this.fail(`Nesting deeper than ${MAX_DEPTH} levels`);
    const start = this.pos;
    const head = PRINT_R_START.exec(this.src.slice(this.pos, this.pos + 300));
    if (!head) this.fail('Expected "Array (" or "Object ("');
    this.pos += head[0].length;
    const entries: ObjectEntry[] = [];
    for (;;) {
      this.skipWs();
      const c = this.src[this.pos];
      if (c === ')') {
        this.pos++;
        break;
      }
      if (c === undefined) this.fail('Unexpected end of input: "(" opened here is never closed', start);
      if (c !== '[') this.fail(`Expected "[key] =>" but found "${c}"`);
      const end = this.lineEnd(this.pos);
      const arrow = this.src.indexOf('] =>', this.pos);
      if (arrow === -1 || arrow > end) this.fail('Expected "] =>" after the key');
      const key = cleanKey(this.src.slice(this.pos + 1, arrow));
      this.pos = arrow + 4;
      if (this.src[this.pos] === ' ') this.pos++;
      entries.push({ key, value: this.value(depth) });
    }
    const isList = entries.every((e, i) => e.key === String(i));
    return isList ? { type: 'array', items: entries.map((e) => e.value) } : { type: 'object', entries };
  }

  private value(depth: number): JsonishNode {
    if (PRINT_R_START.test(this.src.slice(this.pos, this.pos + 300))) {
      // Nested containers start on the same line as "=>", with "(" on the next one.
      return this.container(depth + 1);
    }
    const start = this.pos;
    let end = this.lineEnd(this.pos);
    let text = this.src.slice(this.pos, end).replace(/\r$/, '');
    // A value that spans lines continues until a "[key] =>" or ")" line or a blank line.
    let multiline = false;
    for (;;) {
      if (end >= this.src.length) break;
      const nextEnd = this.lineEnd(end + 1);
      const line = this.src.slice(end + 1, nextEnd).replace(/\r$/, '');
      const trimmed = line.trim();
      if (trimmed === '' || trimmed === ')' || /^\[[^\n]*?\] =>/.test(trimmed)) break;
      text += '\n' + line;
      multiline = true;
      end = nextEnd;
    }
    this.pos = end;
    if (multiline) this.warn.add('Multi-line value joined; print_r output cannot show where it ends for sure', start);
    return this.infer(text);
  }

  private infer(text: string): JsonishNode {
    if (!this.opts.inferTypes) return str(text);
    if (JSON_NUMBER.test(text)) return num(text);
    if (text === '') {
      this.warn.add('print_r prints false and null as empty text; they became ""');
      return str('');
    }
    return text === 'null' ? NULL : str(text);
  }
}

/** `[name:protected]` / `[name:Foo:private]` → `name`. */
function cleanKey(key: string): string {
  return key.replace(/:[\w\\]+:private$/, '').replace(/:(protected|private|public)$/, '');
}
