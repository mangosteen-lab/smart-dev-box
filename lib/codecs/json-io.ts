/**
 * JSON in and out for binary formats.
 *
 * Decoders produce plain JS values plus `bigint` (printed as raw digits),
 * `Uint8Array` (printed as {"$binary": "<base64>"}), `Date`, and `Map` (for
 * maps whose keys are not strings). Encoders read JSON (or any JSON-ish input)
 * through the Fix JSON parser, so big integers keep every digit.
 */
import { convert, type JsonishNode } from '../jsonish';
import { base64ToBytes, bytesToBase64 } from './bytes';

export type Decoded =
  | null
  | undefined
  | boolean
  | number
  | bigint
  | string
  | Uint8Array
  | Date
  | Decoded[]
  | Map<Decoded, Decoded>
  | { [key: string]: Decoded };

/** JSON text for a decoded value. */
export function toJson(value: Decoded, indent = 2): string {
  return write(value, ' '.repeat(indent), '\n', new Set());
}

function key(k: Decoded): string {
  if (typeof k === 'string') return k;
  if (typeof k === 'number' || typeof k === 'bigint' || typeof k === 'boolean') return String(k);
  if (k === null) return 'null';
  return toJson(k, 0);
}

function write(v: Decoded, unit: string, nl: string, seen: Set<unknown>): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'number') return Number.isFinite(v) ? String(Object.is(v, -0) ? 0 : v) : JSON.stringify(String(v));
  if (typeof v === 'string') return JSON.stringify(v);
  const colon = unit ? ': ' : ':';
  if (v instanceof Uint8Array) return `{"$binary"${colon}${JSON.stringify(bytesToBase64(v))}}`;
  if (v instanceof Date) return `{"$date"${colon}${JSON.stringify(Number.isNaN(v.getTime()) ? 'Invalid Date' : v.toISOString())}}`;
  if (seen.has(v)) return '"[Circular]"';
  seen.add(v);
  const inner = unit ? nl + unit : '';
  let out: string;
  if (Array.isArray(v)) {
    out = v.length === 0 ? '[]' : '[' + v.map((x) => inner + write(x, unit, inner, seen)).join(',') + (unit ? nl : '') + ']';
  } else {
    const entries: [string, Decoded][] = v instanceof Map ? [...v.entries()].map(([k, x]) => [key(k), x]) : Object.entries(v);
    out =
      entries.length === 0
        ? '{}'
        : '{' +
          entries.map(([k, x]) => inner + JSON.stringify(k) + (unit ? ': ' : ':') + write(x, unit, inner, seen)).join(',') +
          (unit ? nl : '') +
          '}';
  }
  seen.delete(v);
  return out;
}

/**
 * Reads JSON (or JSON5 / Python dict / … via Fix JSON) into a JS value.
 * Integers beyond 2^53 become bigint; {"$binary": "<base64>"} becomes bytes;
 * {"$date": "..."} becomes a Date. Other $-wrappers are left as objects.
 */
export function fromJson(input: string): Decoded {
  const r = convert(input, { indent: 0 });
  if (!r.ok) throw new Error(r.error);
  return fromNode(r.ast);
}

function fromNode(node: JsonishNode): Decoded {
  switch (node.type) {
    case 'object': {
      if (node.entries.length === 1) {
        const [{ key: k, value }] = node.entries;
        if (k === '$binary' && value.type === 'string') return base64ToBytes(value.value);
        if (k === '$date' && value.type === 'string') return new Date(value.value);
      }
      const out: { [key: string]: Decoded } = {};
      for (const e of node.entries) out[e.key] = fromNode(e.value);
      return out;
    }
    case 'array':
      return node.items.map(fromNode);
    case 'string':
      return node.value;
    case 'number': {
      if (/^-?[0-9]+$/.test(node.raw)) {
        const n = Number(node.raw);
        return Number.isSafeInteger(n) ? n : BigInt(node.raw);
      }
      return Number(node.raw);
    }
    case 'boolean':
      return node.value;
    case 'null':
      return null;
    default:
      return null;
  }
}
