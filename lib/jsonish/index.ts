/**
 * JSON-ish → strict JSON (RFC 8259). Pure TypeScript, no runtime dependencies,
 * no eval. See dialects.ts for the supported input formats.
 */
import type { JsonishNode } from './ast';
import { str } from './ast';
import { classifyLiteral, sniff, type DialectScore } from './detect';
import { DIALECT_LABELS, type Dialect } from './dialects';
import { JsonishError, WarningSink, type JsonishWarning } from './errors';
import { normalize, printJson, type NonFiniteMode, type WrapperMode } from './normalize';
import { GoParser, JavaParser } from './parse-bare';
import { LiteralParser, type EscapeMode, type LiteralOptions } from './parse-literal';
import { PRINT_R_START, PrintRParser } from './parse-print-r';
import { emit, type EmitOptions } from './emit';

export type { JsonishNode } from './ast';
export type { Dialect } from './dialects';
export { DIALECTS, DIALECT_LABELS, isDialect } from './dialects';
export { JsonishError, type JsonishWarning } from './errors';
export { printJson } from './normalize';
export { sniff, type DialectScore } from './detect';
export { emit, stringLiteral, EMIT_TARGETS, STRING_LANGUAGES, type EmitOptions, type EmitTarget, type StringLanguage, type QuoteStyle } from './emit';

export interface ConvertOptions {
  /** Force a dialect instead of detecting it. */
  dialect?: Dialect | 'auto';
  /** Unquoted dumps: turn numbers / true / false / null into JSON types. Default true. */
  inferTypes?: boolean;
  /** Decimal, datetime, ObjectId, ...: plain values or MongoDB extended JSON. Default plain. */
  wrapperMode?: WrapperMode;
  /** NaN / Infinity / undefined: null (default) or a string. */
  nonFinite?: NonFiniteMode;
  /** Replace string values holding JSON objects/arrays. Default: on for stringified JSON only. */
  unwrapNested?: boolean;
  /** Spaces, a string such as "\t", or 0 for minified output. Default 2. */
  indent?: number | string;
}

export interface ConvertSuccess {
  ok: true;
  output: string;
  /** JSON-only AST of the output. */
  ast: JsonishNode;
  dialect: Dialect;
  dialectLabel: string;
  /** 1 when the dialect was chosen by the caller. */
  confidence: number;
  /** Other dialects that looked plausible, best first. */
  candidates: DialectScore[];
  warnings: JsonishWarning[];
}

export interface ConvertFailure {
  ok: false;
  error: string;
  line?: number;
  column?: number;
  dialect?: Dialect;
  candidates: DialectScore[];
  warnings: JsonishWarning[];
}

export type ConvertResult = ConvertSuccess | ConvertFailure;

interface Parsed {
  node: JsonishNode;
  dialect: Dialect;
  confidence?: number;
}

const ESCAPES: Partial<Record<Dialect, EscapeMode>> = {
  json5: 'js',
  mongo: 'js',
  python: 'python',
  ruby: 'ruby',
  php: 'php',
};

/** Converts JSON-ish text to strict JSON. Never throws for bad input. */
export function convert(input: string, options: ConvertOptions = {}): ConvertResult {
  const forced = options.dialect && options.dialect !== 'auto' ? options.dialect : null;
  const candidates = sniff(input);
  let warn = new WarningSink(input);

  if (!input.trim()) {
    return { ok: false, error: 'Input is empty', candidates, warnings: [] };
  }

  let parsed: Parsed | null = null;
  const errors: { err: JsonishError; dialect: Dialect; confidence: number }[] = [];

  const order: DialectScore[] = forced ? [{ dialect: forced, confidence: 1 }] : candidates;
  for (const candidate of order) {
    try {
      parsed = parseAs(input, candidate.dialect, options, warn, !forced);
      parsed.confidence ??= forced ? 1 : candidate.confidence;
      break;
    } catch (err) {
      if (!(err instanceof JsonishError)) throw err;
      errors.push({ err, dialect: candidate.dialect, confidence: candidate.confidence });
      warn = new WarningSink(input);
    }
  }

  if (!parsed) {
    // Strict JSON is always tried first, but when the input clearly looks like
    // another dialect, that dialect's error is the useful one.
    const best = errors.find((x) => x.dialect !== 'json' && x.confidence >= 0.8) ?? errors[0];
    const e = best?.err;
    const errorDialect = best?.dialect;
    return {
      ok: false,
      error: e ? `${e.message}${errorDialect ? ` (parsed as ${DIALECT_LABELS[errorDialect]})` : ''}` : 'Could not recognize this format',
      line: e?.line,
      column: e?.column,
      dialect: errorDialect,
      candidates,
      warnings: [],
    };
  }

  const unwrapNested = options.unwrapNested ?? parsed.dialect === 'stringified';
  const ast = normalize(
    parsed.node,
    { wrapperMode: options.wrapperMode ?? 'plain', nonFinite: options.nonFinite ?? 'null', unwrapNested },
    warn,
  );
  return {
    ok: true,
    output: printJson(ast, options.indent ?? 2),
    ast,
    dialect: parsed.dialect,
    dialectLabel: DIALECT_LABELS[parsed.dialect],
    confidence: parsed.confidence ?? 1,
    candidates,
    warnings: warn.finish(),
  };
}

function literalOptions(dialect: Dialect): LiteralOptions {
  if (dialect === 'json') return { strict: true, escapes: 'json' };
  if (dialect === 'jsonc') return { strict: true, comments: true, trailingCommas: true, escapes: 'json' };
  return { escapes: ESCAPES[dialect] ?? 'js' };
}

/** Parses `input` as `dialect`. Throws JsonishError. */
function parseAs(input: string, dialect: Dialect, options: ConvertOptions, warn: WarningSink, refine: boolean): Parsed {
  const inferTypes = options.inferTypes ?? true;
  switch (dialect) {
    case 'java-map':
    case 'java-tostring': {
      const p = new JavaParser(input, { inferTypes }, warn);
      const node = p.parseDocument();
      // Named by the outermost shape: {k=v} is a Map even when it holds toString() objects.
      const named = p.sawNamedObject && input.trimStart()[0] !== '{';
      return { node, dialect: refine ? (named ? 'java-tostring' : 'java-map') : dialect };
    }
    case 'go':
      return { node: new GoParser(input, { inferTypes }, warn).parseDocument(), dialect };
    case 'php':
      if (PRINT_R_START.test(input.trimStart().slice(0, 300))) {
        return { node: new PrintRParser(input, { inferTypes }, warn).parseDocument(), dialect };
      }
      break;
    case 'ndjson':
      return { node: parseNdjson(input), dialect };
    case 'stringified':
      return { node: parseStringified(input, warn), dialect };
  }

  const p = new LiteralParser(input, literalOptions(dialect), warn);
  const node = p.parseDocument();
  if (!refine || dialect === 'json' || dialect === 'jsonc') return { node, dialect };
  const first = input.trimStart()[0];
  const refined = classifyLiteral(p.features, first);
  if (!refined) {
    // No dialect-specific syntax: either strict JSON, or JSON with lenient
    // details (raw newlines in strings, odd whitespace) that JSON5 accepts.
    try {
      new LiteralParser(input, literalOptions('json'), new WarningSink(input)).parseDocument();
      return { node, dialect: 'json', confidence: 0.99 };
    } catch {
      return { node, dialect: 'json5', confidence: 0.7 };
    }
  }
  // Re-parse when the real dialect escapes strings differently (e.g. PHP single quotes).
  if ((ESCAPES[refined.dialect] ?? 'js') !== (ESCAPES[dialect] ?? 'js') && refined.dialect !== 'jsonc') {
    try {
      const again = new LiteralParser(input, literalOptions(refined.dialect), new WarningSink(input)).parseDocument();
      return { node: again, dialect: refined.dialect, confidence: refined.confidence };
    } catch {
      return { node, dialect, confidence: refined.confidence * 0.8 };
    }
  }
  return { node, dialect: refined.dialect, confidence: refined.confidence };
}

/** One strict JSON value per non-blank line → array. Errors keep their real line numbers. */
function parseNdjson(input: string): JsonishNode {
  const items: JsonishNode[] = [];
  let start = 0;
  while (start <= input.length) {
    let end = input.indexOf('\n', start);
    if (end === -1) end = input.length;
    let lineEnd = end;
    if (input[lineEnd - 1] === '\r') lineEnd--;
    if (input.slice(start, lineEnd).trim()) {
      const sink = new WarningSink(input);
      items.push(new LiteralParser(input, { strict: true, escapes: 'json' }, sink, start, lineEnd).parseDocument());
    }
    start = end + 1;
  }
  if (items.length < 2) throw new JsonishError('NDJSON needs at least two lines with one JSON value each', input, 0);
  return { type: 'array', items };
}

/**
 * A JSON string literal ("{\"a\":1}"), a single-quoted one, or escaped JSON
 * without the outer quotes ({\"a\":1}). Unwraps up to 8 layers.
 */
function parseStringified(input: string, warn: WarningSink): JsonishNode {
  let text = input.trim();
  if ((text[0] === '{' || text[0] === '[') && text.includes('\\"')) {
    text = '"' + text + '"';
  }
  let node: JsonishNode = str(text);
  let layers = 0;
  for (; layers < 8; layers++) {
    if (node.type !== 'string') break;
    const t = node.value.trim();
    const quoted = t[0] === '"' || t[0] === "'";
    if (layers > 0 && !quoted && t[0] !== '{' && t[0] !== '[') break;
    try {
      node = quoted
        ? new LiteralParser(t, { strict: t[0] === '"', escapes: t[0] === '"' ? 'json' : 'js' }, warn).parseDocument()
        : new LiteralParser(t, { strict: true, escapes: 'json' }, warn).parseDocument();
    } catch (err) {
      if (layers === 0 && err instanceof JsonishError) {
        // Re-raise against the original input so line/column point at the user's text.
        throw new JsonishError(err.reason, input, input.indexOf(t) + err.offset);
      }
      if (layers > 0) break;
      throw err;
    }
  }
  if (node.type === 'string' && layers <= 1) {
    throw new JsonishError('The string does not contain JSON', input, 0);
  }
  return node;
}

export interface CodeResult {
  ok: boolean;
  output: string;
  language: string;
  error?: string;
  line?: number;
  column?: number;
  /** Dialect the input was read as (JSON, or any JSON-ish dialect). */
  dialect?: Dialect;
  warnings: string[];
}

/** JSON (or any JSON-ish input) → a language literal. */
export function jsonToCode(input: string, opts: EmitOptions & { dialect?: Dialect | 'auto' }): CodeResult {
  const parsed = convert(input, { dialect: opts.dialect, indent: 0 });
  if (!parsed.ok) {
    return { ok: false, output: '', language: 'text', error: parsed.error, line: parsed.line, column: parsed.column, warnings: [] };
  }
  const result = emit(parsed.ast, opts);
  return {
    ok: true,
    output: result.output,
    language: result.language,
    dialect: parsed.dialect,
    warnings: [...parsed.warnings.map((w) => w.message), ...result.warnings],
  };
}
