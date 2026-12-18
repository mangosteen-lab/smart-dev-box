/**
 * Dialect detection in two steps:
 *  1. `sniff` scores dialects from cheap markers in the first 64 KB.
 *  2. `convert` (index.ts) tries the candidates in score order; the first that
 *     parses wins, and parser features refine the dialect for the literal family.
 */
import type { Dialect } from './dialects';
import type { Feature } from './parse-literal';
import { PRINT_R_START } from './parse-print-r';

export interface DialectScore {
  dialect: Dialect;
  confidence: number;
}

const SAMPLE = 64 * 1024;

const MONGO = /\b(ObjectId|ObjectID|ISODate|NumberLong|NumberInt|NumberDecimal|Decimal128|BinData|Timestamp|DBRef)\s*\(|\bnew Date\s*\(/;
const PY_CTOR = /\b(Decimal|datetime\.\w+|OrderedDict|defaultdict|UUID|frozenset)\(/;
const PY_KEYWORD = /[\s,:[({](True|False|None)[\s,)\]}]/;
const PY_PREFIX = /[\s,:[({][bBuU]'/;
const JAVA_NAMED = /^([a-z_$][\w$]*\.)*[A-Z][\w$]*[({[]\s*([A-Za-z_$][\w$]*=|[)}\]])/;
const JAVA_MAP = /^\{\s*[^=,{}[\]"':\s][^=,{}[\]"':]*=/;
const JAVA_MAP_LIST = /^\[\s*\{\s*[^=,{}[\]"':\s][^=,{}[\]"':]*=/;
// %+v puts no space after the colon and never separates fields with ", ".
const GO_STRUCT = /^&?\{[A-Za-z_]\w*:[^\s]/;
const GO_MAP = /^(\[\s*)?map\[/;
const UNQUOTED_KEY = /[{,]\s*[A-Za-z_$][\w$]*\s*:[\s"'[{\-0-9tfnNIu]/;
const JS_SPECIAL = /[\s,:[]-?(undefined|NaN|Infinity)[\s,\]}]/;
const TRAILING_COMMA = /,\s*[}\]]/;
const QUOTED_KEY = /[{,]\s*["'][^"'\n]*["']\s*(:|=>)/;
const RUBY_SYMBOL = /(^|[\s{,[]):[A-Za-z_]\w*\s*=>|=>\s*:[A-Za-z_]|=>\s*nil\b|[\s{,]\w+:\s/;

/** Ranks candidate dialects for `input`. Cheap: regexes over a bounded sample only. */
export function sniff(input: string): DialectScore[] {
  const s = input.slice(0, SAMPLE).trimStart().replace(/^﻿/, '');
  const scores = new Map<Dialect, number>();
  const add = (d: Dialect, c: number) => scores.set(d, Math.max(scores.get(d) ?? 0, c));
  const first = s[0] ?? '';
  const startsLiteral = first === '{' || first === '[' || first === '(';

  // A quoted string is valid JSON by itself, so stringified JSON must be tried first.
  if (first === '"' && (s[1] === '{' || s[1] === '[' || s.startsWith('"\\"'))) add('stringified', 0.995);
  if ((first === '{' || first === '[') && /^[{[]\s*\\"/.test(s)) add('stringified', 0.95);
  if (first === "'" && (s[1] === '{' || s[1] === '[')) add('stringified', 0.9);

  if (looksLikeNdjson(s)) add('ndjson', 0.96);
  if (first === '{' || first === '[' || first === '"' || /^[-0-9tfn]/.test(first)) add('json', 0.99);

  if (MONGO.test(s)) add('mongo', 0.95);
  if (PRINT_R_START.test(s)) add('php', 0.96);
  if (/^array\s*\(/i.test(s) || /^\\?[\w\\]+::__set_state\(/.test(s) || /^\(object\)\s*array/i.test(s)) add('php', 0.95);

  const arrow = s.indexOf('=>');
  if (arrow !== -1 && startsLiteral) {
    const brace = s.indexOf('{');
    if (first === '[' && (brace === -1 || arrow < brace) && !RUBY_SYMBOL.test(s)) add('php', 0.88);
    else add('ruby', RUBY_SYMBOL.test(s) ? 0.93 : 0.88);
  }

  if (startsLiteral && (PY_KEYWORD.test(s) || PY_CTOR.test(s) || PY_PREFIX.test(s))) add('python', 0.92);
  if (/^[{[(]\s*'/.test(s)) add('python', 0.8);

  if (/^\s*[{[]/.test(s) && (s.includes('//') || s.includes('/*'))) add('jsonc', 0.9);
  if (startsLiteral && (UNQUOTED_KEY.test(s) || JS_SPECIAL.test(s) || TRAILING_COMMA.test(s))) add('json5', 0.88);

  if (GO_MAP.test(s)) add('go', 0.95);
  const goLike = !s.includes(', ');
  if (goLike && GO_STRUCT.test(s)) add('go', 0.85);
  if (goLike && /^\[\s*&?\{[A-Za-z_]\w*:[^\s]/.test(s)) add('go', 0.85);

  if (JAVA_NAMED.test(s) || /^\[\s*([a-z_$][\w$]*\.)*[A-Z][\w$]*[({[]\s*[A-Za-z_$][\w$]*=/.test(s)) add('java-tostring', 0.92);
  if (JAVA_MAP.test(s) || JAVA_MAP_LIST.test(s)) add('java-map', 0.9);

  // Low-confidence fallbacks so a trial parse still gets a chance.
  if (startsLiteral) {
    add('json5', 0.5);
    add('python', 0.45);
    // Quoted keys mean a JSON-family document; lossy parsers would only hide its real error.
    const quotedKeys = QUOTED_KEY.test(s);
    if (s.includes('=') && !quotedKeys) add('java-map', 0.4);
    if ((first === '{' || first === '[') && !quotedKeys && !s.includes(',') && !/["']/.test(s)) add('go', 0.35);
  } else if (/^[A-Za-z_$]/.test(s) && /[({[]/.test(s)) {
    if (s.includes('=')) add('java-tostring', 0.4);
    add('json5', 0.3);
  } else if (s.startsWith('&{') || s.startsWith('map[')) {
    add('go', 0.5);
  }

  return [...scores.entries()]
    .map(([dialect, confidence]) => ({ dialect, confidence }))
    .sort((a, b) => b.confidence - a.confidence);
}

/** Two or more non-blank lines, each starting with { or [, and the first line closing itself. */
function looksLikeNdjson(s: string): boolean {
  const lines = s.split('\n', 50).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;
  const complete = s.length < SAMPLE ? lines : lines.slice(0, -1);
  const closes = (l: string) => /[}\]],?$/.test(l);
  return (
    complete.every((l) => l[0] === '{' || l[0] === '[') &&
    closes(complete[0]) &&
    !(complete[0] === '[' || complete[0] === '{')
  );
}

/**
 * After a lenient literal parse, names the dialect from the syntax actually used.
 * Returns null when nothing beyond strict JSON was used.
 */
export function classifyLiteral(features: Set<Feature>, first: string): DialectScore | null {
  const has = (...f: Feature[]) => f.some((x) => features.has(x));
  if (has('mongoCtor')) return { dialect: 'mongo', confidence: 0.96 };
  if (has('phpArray', 'phpKeyword')) return { dialect: 'php', confidence: 0.94 };
  if (has('arrow')) {
    if (first === '[' && !has('rubySymbol', 'rubyNil')) return { dialect: 'php', confidence: 0.88 };
    return { dialect: 'ruby', confidence: has('rubySymbol', 'rubyNil') ? 0.95 : 0.9 };
  }
  if (has('rubyNil')) return { dialect: 'ruby', confidence: 0.85 };
  if (has('pyKeyword', 'pyTuple', 'pySet', 'pyCtor', 'pyStrPrefix', 'pyFloatSpecial', 'pyRepr')) {
    return { dialect: 'python', confidence: 0.94 };
  }
  if (has('unquotedKey', 'jsSpecial', 'jsNumber')) return { dialect: 'json5', confidence: 0.93 };
  if (has('singleQuote')) return { dialect: 'python', confidence: 0.82 };
  if (has('comment', 'hashComment')) return { dialect: 'jsonc', confidence: 0.93 };
  if (has('trailingComma')) return { dialect: 'json5', confidence: 0.86 };
  return null;
}
