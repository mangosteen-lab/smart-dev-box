/**
 * Emitters: strict-JSON AST → language literals.
 * Input nodes must already be normalized (object / array / string / number / boolean / null).
 */
import type { JsonishNode } from './ast';
import { printJson } from './normalize';

export type EmitTarget = 'json' | 'python' | 'javascript' | 'php' | 'ruby' | 'java' | 'string';
export type StringLanguage = 'java' | 'csharp' | 'python' | 'go' | 'javascript';
export type QuoteStyle = 'single' | 'double';

export interface EmitOptions {
  target: EmitTarget;
  /** Spaces, a string such as "\t", or 0 for one line. Default 2. */
  indent?: number | string;
  /** Python and JavaScript strings. Default: single for Python and JS. */
  quote?: QuoteStyle;
  /** For target "string": which language's string literal to produce. Default java. */
  stringLanguage?: StringLanguage;
}

export interface EmitResult {
  output: string;
  /** Syntax-highlighting hint. */
  language: string;
  warnings: string[];
}

export const EMIT_TARGETS: { id: EmitTarget; label: string }[] = [
  { id: 'python', label: 'Python dict' },
  { id: 'javascript', label: 'JavaScript object' },
  { id: 'php', label: 'PHP array' },
  { id: 'ruby', label: 'Ruby hash' },
  { id: 'java', label: 'Java Map.of / List.of' },
  { id: 'string', label: 'String literal (minified JSON)' },
  { id: 'json', label: 'JSON' },
];

export const STRING_LANGUAGES: { id: StringLanguage; label: string }[] = [
  { id: 'java', label: 'Java' },
  { id: 'csharp', label: 'C#' },
  { id: 'python', label: 'Python' },
  { id: 'go', label: 'Go' },
  { id: 'javascript', label: 'JavaScript' },
];

export function emit(node: JsonishNode, opts: EmitOptions): EmitResult {
  const indent = opts.indent ?? 2;
  const unit = typeof indent === 'number' ? ' '.repeat(Math.max(0, Math.min(indent, 10))) : indent;
  const warnings = new Set<string>();
  const warn = (m: string) => warnings.add(m);
  const nl = unit ? '\n' : '';
  let output: string;
  let language: string;
  switch (opts.target) {
    case 'json':
      output = printJson(node, indent);
      language = 'json';
      break;
    case 'python':
      output = new PythonEmitter(unit, opts.quote ?? 'single').value(node, nl);
      language = 'python';
      break;
    case 'javascript':
      output = new JsEmitter(unit, opts.quote ?? 'single', warn).value(node, nl);
      language = 'javascript';
      break;
    case 'php':
      output = new PhpEmitter(unit, warn).value(node, nl);
      language = 'php';
      break;
    case 'ruby':
      output = new RubyEmitter(unit).value(node, nl);
      language = 'ruby';
      break;
    case 'java':
      output = new JavaEmitter(unit, warn).value(node, nl);
      language = 'java';
      break;
    case 'string': {
      const lang = opts.stringLanguage ?? 'java';
      output = stringLiteral(printJson(node, 0), lang, opts.quote);
      language = lang;
      break;
    }
  }
  return { output, language, warnings: [...warnings] };
}

// ── Shared layout ───────────────────────────────────────────────────────────

abstract class Emitter {
  constructor(protected readonly unit: string) {}

  /** `nl` is the newline plus current indentation, or '' for one-line output. */
  abstract value(node: JsonishNode, nl: string): string;

  /** Lays out already-rendered children between `open` and `close`. */
  protected block(open: string, close: string, parts: string[], nl: string, oneLineSep = ', '): string {
    if (parts.length === 0) return open + close;
    if (!this.unit) return open + parts.join(oneLineSep) + close;
    const inner = nl + this.unit;
    return open + inner + parts.join(',' + inner) + nl + close;
  }

  protected inner(nl: string): string {
    return this.unit ? nl + this.unit : '';
  }
}

const isBigInt = (raw: string) => /^-?[0-9]+$/.test(raw) && !Number.isSafeInteger(Number(raw));

// ── Python ─────────────────────────────────────────────────────────────────

class PythonEmitter extends Emitter {
  constructor(unit: string, private readonly quote: QuoteStyle) {
    super(unit);
  }

  value(node: JsonishNode, nl: string): string {
    const inner = this.inner(nl);
    switch (node.type) {
      case 'object':
        return this.block('{', '}', node.entries.map((e) => `${this.str(e.key)}: ${this.value(e.value, inner)}`), nl);
      case 'array':
        return this.block('[', ']', node.items.map((i) => this.value(i, inner)), nl);
      case 'string':
        return this.str(node.value);
      case 'number':
        return node.raw;
      case 'boolean':
        return node.value ? 'True' : 'False';
      default:
        return 'None';
    }
  }

  private str(s: string): string {
    const q = this.quote === 'single' ? "'" : '"';
    return q + escapeC(s, q, 'python') + q;
  }
}

// ── JavaScript ─────────────────────────────────────────────────────────────

const JS_IDENT = /^[A-Za-z_$][\w$]*$/;

class JsEmitter extends Emitter {
  constructor(unit: string, private readonly quote: QuoteStyle, private readonly warn: (m: string) => void) {
    super(unit);
  }

  value(node: JsonishNode, nl: string): string {
    const inner = this.inner(nl);
    switch (node.type) {
      case 'object':
        return this.block('{', '}', node.entries.map((e) => `${this.key(e.key)}: ${this.value(e.value, inner)}`), nl);
      case 'array':
        return this.block('[', ']', node.items.map((i) => this.value(i, inner)), nl);
      case 'string':
        return this.str(node.value);
      case 'number':
        if (isBigInt(node.raw)) {
          this.warn('Integers beyond 2^53 were written as BigInt literals (123n) to keep their precision');
          return node.raw + 'n';
        }
        return node.raw;
      case 'boolean':
        return String(node.value);
      default:
        return 'null';
    }
  }

  private key(k: string): string {
    // A literal "__proto__" key would set the prototype; a computed key defines a property.
    if (k === '__proto__') return `[${this.str(k)}]`;
    return JS_IDENT.test(k) ? k : this.str(k);
  }

  private str(s: string): string {
    const q = this.quote === 'single' ? "'" : '"';
    return q + escapeC(s, q, 'javascript') + q;
  }
}

// ── PHP ────────────────────────────────────────────────────────────────────

class PhpEmitter extends Emitter {
  constructor(unit: string, private readonly warn: (m: string) => void) {
    super(unit);
  }

  value(node: JsonishNode, nl: string): string {
    const inner = this.inner(nl);
    switch (node.type) {
      case 'object': {
        // An empty PHP array encodes back to [], so empty objects need the cast.
        if (node.entries.length === 0) return '(object) []';
        if (node.entries.every((e, i) => e.key === String(i))) {
          this.warn('PHP turns keys "0", "1", … into a list; json_encode will print an array for those objects');
        }
        return this.block('[', ']', node.entries.map((e) => `${phpStr(e.key)} => ${this.value(e.value, inner)}`), nl);
      }
      case 'array':
        return this.block('[', ']', node.items.map((i) => this.value(i, inner)), nl);
      case 'string':
        return phpStr(node.value);
      case 'number':
        if (/^-?[0-9]+$/.test(node.raw) && BigInt(node.raw) > LONG_MAX) {
          this.warn('Integers beyond PHP_INT_MAX become floats in PHP and lose precision');
        }
        return node.raw;
      case 'boolean':
        return String(node.value);
      default:
        return 'null';
    }
  }
}

/** Single-quoted PHP string: only \\ and \' are escapes. */
function phpStr(s: string): string {
  return "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

// ── Ruby ───────────────────────────────────────────────────────────────────

class RubyEmitter extends Emitter {
  value(node: JsonishNode, nl: string): string {
    const inner = this.inner(nl);
    switch (node.type) {
      case 'object':
        return this.block('{', '}', node.entries.map((e) => `${rubyStr(e.key)} => ${this.value(e.value, inner)}`), nl);
      case 'array':
        return this.block('[', ']', node.items.map((i) => this.value(i, inner)), nl);
      case 'string':
        return rubyStr(node.value);
      case 'number':
        return node.raw;
      case 'boolean':
        return String(node.value);
      default:
        return 'nil';
    }
  }
}

function rubyStr(s: string): string {
  // `#` before {, $ or @ would start interpolation in a double-quoted string.
  return '"' + escapeC(s, '"', 'ruby').replace(/#(?=[{$@])/g, '\\#') + '"';
}

// ── Java ───────────────────────────────────────────────────────────────────

// BigInt() calls rather than 123n literals: the Jest transform targets ES2017.
const INT_MAX = BigInt('2147483647');
const LONG_MAX = BigInt('9223372036854775807');
const ZERO = BigInt(0);

class JavaEmitter extends Emitter {
  constructor(unit: string, private readonly warn: (m: string) => void) {
    super(unit);
  }

  value(node: JsonishNode, nl: string): string {
    const inner = this.inner(nl);
    switch (node.type) {
      case 'object': {
        if (node.entries.length === 0) return 'Map.of()';
        if (hasNullChild(node)) {
          this.warn('Map.of rejects null values, so maps holding null use new LinkedHashMap<>() {{ put(...); }}');
          const body = node.entries.map((e) => `put(${javaStr(e.key)}, ${this.value(e.value, inner)});`);
          if (!this.unit) return `new LinkedHashMap<String, Object>() {{ ${body.join(' ')} }}`;
          return `new LinkedHashMap<String, Object>() {{${inner}${body.join(inner)}${nl}}}`;
        }
        if (node.entries.length > 1) this.warn('Map.of and Map.ofEntries do not keep key order; wrap in new LinkedHashMap<>(...) if order matters');
        if (node.entries.length <= 10) {
          return this.block('Map.of(', ')', node.entries.map((e) => `${javaStr(e.key)}, ${this.value(e.value, inner)}`), nl);
        }
        this.warn('Map.of takes at most 10 entries, so larger maps use Map.ofEntries(Map.entry(...), ...)');
        return this.block('Map.ofEntries(', ')', node.entries.map((e) => `Map.entry(${javaStr(e.key)}, ${this.value(e.value, inner)})`), nl);
      }
      case 'array':
        if (hasNullChild(node)) {
          this.warn('List.of rejects null elements, so lists holding null use Arrays.asList(...)');
          return this.block('Arrays.asList(', ')', node.items.map((i) => this.value(i, inner)), nl);
        }
        return this.block('List.of(', ')', node.items.map((i) => this.value(i, inner)), nl);
      case 'string':
        return javaStr(node.value);
      case 'number':
        return this.number(node.raw);
      case 'boolean':
        return String(node.value);
      default:
        return 'null';
    }
  }

  private number(raw: string): string {
    if (/^-?[0-9]+$/.test(raw)) {
      const n = BigInt(raw);
      const abs = n < ZERO ? -n : n;
      if (abs <= INT_MAX) return raw;
      if (abs <= LONG_MAX) return raw + 'L';
      this.warn('Integers beyond Long range use new BigInteger("..."); import java.math.BigInteger');
      return `new BigInteger("${raw}")`;
    }
    if (!Number.isFinite(Number(raw))) {
      this.warn('Numbers beyond double range use new BigDecimal("..."); import java.math.BigDecimal');
      return `new BigDecimal("${raw}")`;
    }
    return raw;
  }
}

function hasNullChild(node: JsonishNode): boolean {
  if (node.type === 'object') return node.entries.some((e) => e.value.type === 'null');
  if (node.type === 'array') return node.items.some((i) => i.type === 'null');
  return false;
}

// ── String escaping ────────────────────────────────────────────────────────

type CLike = 'python' | 'javascript' | 'ruby' | 'java' | 'csharp' | 'go';

const hex = (code: number, width: number) => code.toString(16).toUpperCase().padStart(width, '0');

/**
 * Escapes `s` for a C-style quoted string in `lang`, delimited by `quote`.
 * Java gets octal escapes for control chars because `\u000a` is translated
 * before lexing and would end the string literal.
 */
function escapeC(s: string, quote: string, lang: CLike): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const code = s.charCodeAt(i);
    if (ch === '\\') out += '\\\\';
    else if (ch === quote) out += '\\' + quote;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (code < 0x20 || code === 0x7f) {
      if (lang === 'java') out += '\\' + code.toString(8).padStart(3, '0');
      else if (lang === 'python' || lang === 'javascript' || lang === 'go') out += '\\x' + hex(code, 2);
      else out += '\\u' + hex(code, 4);
    } else if (code === 0x2028 || code === 0x2029) {
      out += lang === 'java' ? ch : '\\u' + hex(code, 4);
    } else if (code >= 0xd800 && code <= 0xdfff) {
      const next = s.charCodeAt(i + 1);
      if (code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
        out += ch + s[++i];
      } else if (lang === 'go' || lang === 'ruby') {
        // Lone surrogates cannot be written in Go or Ruby strings.
        out += '�';
      } else {
        out += '\\u' + hex(code, 4);
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function javaStr(s: string): string {
  return '"' + escapeC(s, '"', 'java') + '"';
}

/** A string literal in `lang` whose value is `text`. */
export function stringLiteral(text: string, lang: StringLanguage, quote?: QuoteStyle): string {
  switch (lang) {
    case 'java':
      return javaStr(text);
    case 'csharp':
      return '"' + escapeC(text, '"', 'csharp') + '"';
    case 'go':
      // Raw strings need no escaping as long as there is no backtick or CR.
      if (!/[`\r]/.test(text)) return '`' + text + '`';
      return '"' + escapeC(text, '"', 'go') + '"';
    case 'python':
    case 'javascript': {
      const q = (quote ?? 'single') === 'single' ? "'" : '"';
      return q + escapeC(text, q, lang) + q;
    }
  }
}
