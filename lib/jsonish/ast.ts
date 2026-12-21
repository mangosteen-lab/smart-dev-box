/**
 * Shared AST for every JSON-ish dialect. Parsers produce it, `normalize` turns it
 * into strict JSON, and the emitters print it as language literals.
 */

export type WrapperKind =
  | 'decimal'
  | 'datetime'
  | 'date'
  | 'objectid'
  | 'long'
  | 'int'
  | 'uuid'
  | 'timestamp'
  | 'binary';

export type SpecialValue = 'NaN' | 'Infinity' | '-Infinity' | 'undefined';

export type JsonishNode =
  | { type: 'object'; entries: ObjectEntry[] }
  | { type: 'array'; items: JsonishNode[] }
  | { type: 'string'; value: string }
  /** `raw` is always valid RFC 8259 number text, so big ints survive untouched. */
  | { type: 'number'; raw: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'null' }
  | { type: 'special'; value: SpecialValue }
  /**
   * Typed wrappers such as Decimal('1.2') or ObjectId("..."). `value` is the
   * canonical text (decimal digits, ISO-8601 date, hex id, base64 payload).
   * Timestamps carry `t` and `i` in `extra`; binary carries `subType`.
   */
  | { type: 'wrapper'; kind: WrapperKind; value: string; extra?: Record<string, string> };

export interface ObjectEntry {
  key: string;
  value: JsonishNode;
}

export const str = (value: string): JsonishNode => ({ type: 'string', value });
export const num = (raw: string): JsonishNode => ({ type: 'number', raw });
export const NULL: JsonishNode = { type: 'null' };
