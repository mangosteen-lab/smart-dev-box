/**
 * Turns a parsed AST into a JSON-only AST (object / array / string / number /
 * boolean / null) according to the user's options, and prints it.
 */
import type { JsonishNode, ObjectEntry } from './ast';
import { NULL, num, str } from './ast';
import type { WarningSink } from './errors';
import { LiteralParser } from './parse-literal';

export type WrapperMode = 'plain' | 'extended';
export type NonFiniteMode = 'null' | 'string';

export interface NormalizeOptions {
  wrapperMode: WrapperMode;
  nonFinite: NonFiniteMode;
  unwrapNested: boolean;
}

export function normalize(node: JsonishNode, opts: NormalizeOptions, warn: WarningSink): JsonishNode {
  return walk(node, opts, warn, 0);
}

function walk(node: JsonishNode, opts: NormalizeOptions, warn: WarningSink, unwrapDepth: number): JsonishNode {
  switch (node.type) {
    case 'object': {
      const entries: ObjectEntry[] = [];
      const index = new Map<string, number>();
      let changed = false;
      for (const e of node.entries) {
        const value = walk(e.value, opts, warn, unwrapDepth);
        const at = index.get(e.key);
        if (at === undefined) {
          index.set(e.key, entries.length);
          entries.push(value === e.value ? e : { key: e.key, value });
          changed ||= value !== e.value;
        } else {
          changed = true;
          // Same rule as JSON.parse: the last value wins, at the first position.
          entries[at] = { key: e.key, value };
          warn.add(`Duplicate key "${e.key}": the last value was kept`);
        }
      }
      return changed ? { type: 'object', entries } : node;
    }
    case 'array': {
      let items: JsonishNode[] | null = null;
      for (let i = 0; i < node.items.length; i++) {
        const v = walk(node.items[i], opts, warn, unwrapDepth);
        if (v !== node.items[i]) (items ??= node.items.slice())[i] = v;
      }
      return items ? { type: 'array', items } : node;
    }
    case 'string':
      return opts.unwrapNested ? unwrapString(node.value, opts, warn, unwrapDepth) ?? node : node;
    case 'special':
      if (opts.nonFinite === 'string') return str(node.value);
      warn.add(`${node.value} has no JSON equivalent and became null`);
      return NULL;
    case 'wrapper':
      return opts.wrapperMode === 'extended' ? extended(node) : plain(node, warn);
    default:
      return node;
  }
}

/** Replaces a string that holds a JSON object or array with the parsed value. */
function unwrapString(value: string, opts: NormalizeOptions, warn: WarningSink, depth: number): JsonishNode | null {
  if (depth > 32) return null;
  const t = value.trim();
  const first = t[0];
  const last = t[t.length - 1];
  if (!((first === '{' && last === '}') || (first === '[' && last === ']'))) return null;
  try {
    const parsed = new LiteralParser(value, { strict: true, escapes: 'json' }, warn).parseDocument();
    return walk(parsed, opts, warn, depth + 1);
  } catch {
    return null;
  }
}

type Wrapper = Extract<JsonishNode, { type: 'wrapper' }>;

function plain(node: Wrapper, warn: WarningSink): JsonishNode {
  switch (node.kind) {
    case 'long':
    case 'int':
      return num(node.value);
    case 'timestamp':
      return {
        type: 'object',
        entries: [
          { key: 't', value: num(node.extra?.t || '0') },
          { key: 'i', value: num(node.extra?.i || '0') },
        ],
      };
    case 'binary':
      warn.add('Binary data kept as its base64 text');
      return str(node.value);
    default:
      return str(node.value);
  }
}

/** MongoDB Extended JSON v2 (canonical form for numbers, relaxed-style dates). */
function extended(node: Wrapper): JsonishNode {
  const one = (key: string, value: JsonishNode): JsonishNode => ({ type: 'object', entries: [{ key, value }] });
  switch (node.kind) {
    case 'objectid':
      return one('$oid', str(node.value));
    case 'datetime':
    case 'date':
      return one('$date', str(node.value));
    case 'decimal':
      return one('$numberDecimal', str(node.value));
    case 'long':
      return one('$numberLong', str(node.value));
    case 'int':
      return one('$numberInt', str(node.value));
    case 'uuid':
      return one('$uuid', str(node.value));
    case 'timestamp':
      return one('$timestamp', {
        type: 'object',
        entries: [
          { key: 't', value: num(node.extra?.t || '0') },
          { key: 'i', value: num(node.extra?.i || '0') },
        ],
      });
    case 'binary': {
      const sub = Number(node.extra?.subType || '0');
      return one('$binary', {
        type: 'object',
        entries: [
          { key: 'base64', value: str(node.value) },
          { key: 'subType', value: str((Number.isFinite(sub) ? sub : 0).toString(16).padStart(2, '0')) },
        ],
      });
    }
  }
}

/**
 * Prints a normalized AST as JSON. `indent` of 0 or '' gives minified output.
 * Numbers are printed from their raw text, so big integers keep every digit.
 */
export function printJson(node: JsonishNode, indent: number | string = 2): string {
  const unit = typeof indent === 'number' ? ' '.repeat(Math.max(0, Math.min(indent, 10))) : indent;
  return write(node, unit, unit ? '\n' : '');
}

/** `nl` is the newline plus the current indentation ('' when minified). */
function write(node: JsonishNode, unit: string, nl: string): string {
  switch (node.type) {
    case 'object': {
      if (node.entries.length === 0) return '{}';
      const inner = unit ? nl + unit : '';
      const colon = unit ? ': ' : ':';
      let out = '{';
      for (let i = 0; i < node.entries.length; i++) {
        const e = node.entries[i];
        out += (i ? ',' : '') + inner + JSON.stringify(e.key) + colon + write(e.value, unit, inner);
      }
      return out + nl + '}';
    }
    case 'array': {
      if (node.items.length === 0) return '[]';
      const inner = unit ? nl + unit : '';
      let out = '[';
      for (let i = 0; i < node.items.length; i++) {
        out += (i ? ',' : '') + inner + write(node.items[i], unit, inner);
      }
      return out + nl + ']';
    }
    case 'number':
      return node.raw;
    case 'boolean':
      return node.value ? 'true' : 'false';
    case 'null':
      return 'null';
    default:
      return JSON.stringify(node.value);
  }
}
