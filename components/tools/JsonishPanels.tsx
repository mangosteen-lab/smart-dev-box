'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePrehydrationInput } from './usePrehydrationInput';
import { useDevboxStore } from '@/store/devbox';
import {
  DIALECTS,
  EMIT_TARGETS,
  STRING_LANGUAGES,
  convert,
  jsonToCode,
  type ConvertOptions,
  type ConvertResult,
  type CodeResult,
  type Dialect,
  type EmitTarget,
  type QuoteStyle,
  type StringLanguage,
} from '@/lib/jsonish';
import { LOSSY_DIALECTS } from '@/lib/jsonish/dialects';
import { track } from '@/lib/analytics';
import type { ToolExample } from '@/lib/tools/seo-data';

/** Above this size conversion waits for the Convert button or Ctrl/Cmd+Enter. */
const AUTO_RUN_LIMIT = 512 * 1024;

type IndentChoice = '2' | '4' | 'tab' | '0';
const INDENTS: { id: IndentChoice; label: string }[] = [
  { id: '2', label: '2 spaces' },
  { id: '4', label: '4 spaces' },
  { id: 'tab', label: 'Tab' },
  { id: '0', label: 'Minified' },
];
const indentValue = (c: IndentChoice): number | string => (c === 'tab' ? '\t' : Number(c));

export interface FixJsonPreset {
  dialect?: Dialect;
}

export interface JsonToCodePreset {
  target?: EmitTarget;
  stringLanguage?: StringLanguage;
}

interface PanelProps<P> {
  preset?: P;
  /** Article pages keep their own input; the main app shares the global input. */
  standalone?: boolean;
  initialInput?: string;
}

/** The main app shares the global input; article pages keep their own. */
function useInput(standalone: boolean, initial: string): [string, (v: string) => void] {
  const storeInput = useDevboxStore((s) => s.input);
  const setStoreInput = useDevboxStore((s) => s.setInput);
  const [local, setLocal] = useState(initial);
  return standalone ? [local, setLocal] : [storeInput, setStoreInput];
}

/** Runs `compute` after typing pauses, or only on demand for very large input. */
function useRunner<T>(input: string, deps: unknown[], compute: () => T): [T | null, () => void, boolean] {
  const [result, setResult] = useState<T | null>(null);
  const manual = input.length > AUTO_RUN_LIMIT;
  const computeRef = useRef(compute);
  computeRef.current = compute;
  const run = useCallback(() => setResult(computeRef.current()), []);

  useEffect(() => {
    if (!input.trim()) {
      setResult(null);
      return;
    }
    if (manual) return;
    const t = setTimeout(run, input.length > 20000 ? 250 : 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, manual, run, ...deps]);

  return [result, run, manual];
}

/** Reports each conversion outcome (never its content) once results settle. */
function useOutcomeTracking(toolId: 'fix-json' | 'json-to-code', standalone: boolean, result: { ok: boolean } | null) {
  useEffect(() => {
    if (!result) return;
    const params = { tool_id: toolId, tool_category: 'conversion', operation: 'convert', surface: standalone ? 'tool_page' : 'panel' } as const;
    track('tool_run', params);
    if (result.ok) track('tool_success', params);
    else track('tool_error', { ...params, error_category: 'invalid_input' });
  }, [toolId, standalone, result]);
}

// ── Fix JSON ────────────────────────────────────────────────────────────────

export function FixJsonPanel({ preset, standalone = false, initialInput = '' }: PanelProps<FixJsonPreset>) {
  const [input, setInput] = useInput(standalone, initialInput);
  const [dialect, setDialect] = useState<Dialect | 'auto'>(preset?.dialect ?? 'auto');
  const [inferTypes, setInferTypes] = useState(true);
  const [wrapperMode, setWrapperMode] = useState<'plain' | 'extended'>('plain');
  const [nonFinite, setNonFinite] = useState<'null' | 'string'>('null');
  const [unwrap, setUnwrap] = useState<'auto' | 'on' | 'off'>('auto');
  const [indent, setIndent] = useState<IndentChoice>('2');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  usePrehydrationInput(textareaRef, input, setInput);

  const options: ConvertOptions = {
    dialect,
    inferTypes,
    wrapperMode,
    nonFinite,
    unwrapNested: unwrap === 'auto' ? undefined : unwrap === 'on',
    indent: indentValue(indent),
  };
  const [result, run, manual] = useRunner<ConvertResult>(
    input,
    [dialect, inferTypes, wrapperMode, nonFinite, unwrap, indent],
    () => convert(input, options),
  );
  useOutcomeTracking('fix-json', standalone, result);

  const effectiveDialect = result?.ok ? result.dialect : dialect === 'auto' ? undefined : dialect;
  const lossy = !effectiveDialect || LOSSY_DIALECTS.has(effectiveDialect);
  const unwrapChecked = unwrap === 'auto' ? effectiveDialect === 'stringified' : unwrap === 'on';

  return (
    <JsonishLayout
      testId="fix-json-panel"
      toolId="fix-json"
      surface={standalone ? 'tool_page' : 'panel'}
      input={input}
      setInput={setInput}
      textareaRef={textareaRef}
      onRun={run}
      manual={manual}
      placeholder={"Paste a Python dict, JS object, Java toString(), Go %+v, Ruby hash, PHP array, MongoDB document…"}
      toolbar={
        <>
          <Field label="Input format">
            <select
              data-testid="fix-json-dialect"
              className="jsonish-select"
              value={dialect}
              onChange={(e) => setDialect(e.target.value as Dialect | 'auto')}
            >
              <option value="auto">Auto-detect</option>
              {DIALECTS.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
          </Field>
          {result?.ok && (
            <span className="jsonish-badge" data-testid="fix-json-detected" title="Detected input format and confidence">
              {dialect === 'auto' ? 'Detected: ' : ''}{result.dialectLabel}
              {dialect === 'auto' && <span className="jsonish-badge-dim"> · {Math.round(result.confidence * 100)}%</span>}
            </span>
          )}
          <Field label="Indent">
            <select className="jsonish-select" value={indent} onChange={(e) => setIndent(e.target.value as IndentChoice)}>
              {INDENTS.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
            </select>
          </Field>
          <Field label="Wrappers" title="Decimal, datetime, ObjectId, ISODate, NumberLong…">
            <select className="jsonish-select" value={wrapperMode} onChange={(e) => setWrapperMode(e.target.value as 'plain' | 'extended')}>
              <option value="plain">Plain values</option>
              <option value="extended">Extended JSON ($oid, $date…)</option>
            </select>
          </Field>
          <Field label="NaN / Infinity / undefined">
            <select className="jsonish-select" value={nonFinite} onChange={(e) => setNonFinite(e.target.value as 'null' | 'string')}>
              <option value="null">null</option>
              <option value="string">&quot;string&quot;</option>
            </select>
          </Field>
          <label className="jsonish-check" title={lossy ? 'Turn unquoted numbers, true/false and null into JSON types' : 'Only applies to unquoted formats such as Java toString or Go %v'}>
            <input type="checkbox" checked={inferTypes} disabled={!lossy} onChange={(e) => setInferTypes(e.target.checked)} />
            Infer types
          </label>
          <label className="jsonish-check" title="Replace string values that contain JSON with the parsed value">
            <input type="checkbox" checked={unwrapChecked} onChange={(e) => setUnwrap(e.target.checked ? 'on' : 'off')} />
            Unwrap nested JSON strings
          </label>
        </>
      }
      output={result?.ok ? result.output : ''}
      outputLabel="JSON"
      downloadName="converted.json"
      error={result && !result.ok ? { message: result.error, line: result.line, column: result.column } : null}
      warnings={result?.ok ? result.warnings.map((w) => (w.line ? `Line ${w.line}, column ${w.column}: ${w.message}` : w.message)) : []}
    />
  );
}

// ── JSON → code literal ─────────────────────────────────────────────────────

export function JsonToCodePanel({ preset, standalone = false, initialInput = '' }: PanelProps<JsonToCodePreset>) {
  const [input, setInput] = useInput(standalone, initialInput);
  const [target, setTarget] = useState<EmitTarget>(preset?.target ?? 'python');
  const [stringLanguage, setStringLanguage] = useState<StringLanguage>(preset?.stringLanguage ?? 'java');
  const [quote, setQuote] = useState<QuoteStyle>('single');
  const [indent, setIndent] = useState<IndentChoice>('2');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  usePrehydrationInput(textareaRef, input, setInput);

  const [result, run, manual] = useRunner<CodeResult>(
    input,
    [target, stringLanguage, quote, indent],
    () => jsonToCode(input, { target, stringLanguage, quote, indent: indentValue(indent) }),
  );
  useOutcomeTracking('json-to-code', standalone, result);
  const quoteApplies = target === 'python' || target === 'javascript' || (target === 'string' && (stringLanguage === 'python' || stringLanguage === 'javascript'));
  const ext: Record<string, string> = { python: 'py', javascript: 'js', php: 'php', ruby: 'rb', java: 'java', csharp: 'cs', go: 'go', json: 'json' };

  return (
    <JsonishLayout
      testId="json-to-code-panel"
      toolId="json-to-code"
      surface={standalone ? 'tool_page' : 'panel'}
      input={input}
      setInput={setInput}
      textareaRef={textareaRef}
      onRun={run}
      manual={manual}
      placeholder="Paste JSON (or any JSON-ish input) to turn into a code literal…"
      toolbar={
        <>
          <Field label="Output">
            <select data-testid="json-to-code-target" className="jsonish-select" value={target} onChange={(e) => setTarget(e.target.value as EmitTarget)}>
              {EMIT_TARGETS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          {target === 'string' && (
            <Field label="Language">
              <select className="jsonish-select" value={stringLanguage} onChange={(e) => setStringLanguage(e.target.value as StringLanguage)}>
                {STRING_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </Field>
          )}
          {quoteApplies && (
            <Field label="Quotes">
              <select className="jsonish-select" value={quote} onChange={(e) => setQuote(e.target.value as QuoteStyle)}>
                <option value="single">&apos;single&apos;</option>
                <option value="double">&quot;double&quot;</option>
              </select>
            </Field>
          )}
          {target !== 'string' && (
            <Field label="Indent">
              <select className="jsonish-select" value={indent} onChange={(e) => setIndent(e.target.value as IndentChoice)}>
                {INDENTS.map((i) => <option key={i.id} value={i.id}>{i.id === '0' ? 'One line' : i.label}</option>)}
              </select>
            </Field>
          )}
          {result?.ok && result.dialect && result.dialect !== 'json' && (
            <span className="jsonish-badge">Input read as {DIALECTS.find((d) => d.id === result.dialect)?.label}</span>
          )}
        </>
      }
      output={result?.ok ? result.output : ''}
      outputLabel={result?.ok ? result.language : 'code'}
      downloadName={`literal.${ext[result?.language ?? ''] ?? 'txt'}`}
      error={result && !result.ok ? { message: result.error ?? 'Invalid input', line: result.line, column: result.column } : null}
      warnings={result?.ok ? result.warnings : []}
    />
  );
}

// ── Shared layout ───────────────────────────────────────────────────────────

function Field({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <label className="jsonish-field" title={title}>
      <span>{label}</span>
      {children}
    </label>
  );
}

interface LayoutProps {
  testId: string;
  toolId: 'fix-json' | 'json-to-code';
  surface: 'tool_page' | 'panel';
  input: string;
  setInput: (v: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onRun: () => void;
  manual: boolean;
  placeholder: string;
  toolbar: ReactNode;
  output: string;
  outputLabel: string;
  downloadName: string;
  error: { message: string; line?: number; column?: number } | null;
  warnings: string[];
}

function JsonishLayout(props: LayoutProps) {
  const { input, setInput, textareaRef, output, error, warnings } = props;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      const el = document.createElement('textarea');
      el.value = output;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
    track('copy_result', { tool_id: props.toolId, tool_category: 'conversion', surface: props.surface });
  };

  const download = () => {
    track('download_result', { tool_id: props.toolId, tool_category: 'conversion', surface: props.surface });
    const url = URL.createObjectURL(new Blob([output], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = props.downloadName;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Moves the caret to the reported error position. */
  const jumpTo = (line?: number, column?: number) => {
    const el = textareaRef.current;
    if (!el || !line) return;
    let offset = 0;
    for (let l = 1; l < line; l++) {
      const nl = input.indexOf('\n', offset);
      if (nl === -1) break;
      offset = nl + 1;
    }
    offset += (column ?? 1) - 1;
    el.focus();
    el.setSelectionRange(offset, offset + 1);
  };

  return (
    <div className="jsonish-panel" data-testid={props.testId}>
      <div className="jsonish-toolbar">{props.toolbar}</div>
      <div className="jsonish-grid">
        <div className="jsonish-pane">
          <div className="jsonish-pane-head">
            <span>input</span>
            <span className="jsonish-pane-meta">
              {input.length ? `${input.length.toLocaleString()} chars` : ''}
              {props.manual && (
                <button type="button" className="jsonish-btn jsonish-btn-primary" onClick={props.onRun}>Convert</button>
              )}
              {input && <button type="button" className="jsonish-btn" onClick={() => setInput('')}>clear</button>}
            </span>
          </div>
          <textarea
            ref={textareaRef}
            data-testid={`${props.testId}-input`}
            className="code-input jsonish-textarea"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                props.onRun();
              }
            }}
            placeholder={props.placeholder}
            spellCheck={false}
            aria-label="Input"
          />
        </div>
        <div className="jsonish-pane">
          <div className="jsonish-pane-head">
            <span>{props.outputLabel}</span>
            <span className="jsonish-pane-meta">
              <button type="button" className="jsonish-btn" onClick={copy} disabled={!output} data-testid={`${props.testId}-copy`}>
                {copied ? 'copied' : 'copy'}
              </button>
              <button type="button" className="jsonish-btn" onClick={download} disabled={!output}>download</button>
            </span>
          </div>
          <div className="jsonish-output" aria-live="polite">
            {error ? (
              <button type="button" className="jsonish-error" onClick={() => jumpTo(error.line, error.column)} data-testid={`${props.testId}-error`}>
                {error.message}
              </button>
            ) : output ? (
              <pre data-testid={`${props.testId}-output`}>{output}</pre>
            ) : (
              <span className="jsonish-empty">
                {props.manual ? 'Large input: press Convert or Ctrl/Cmd+Enter.' : 'Output appears here.'}
              </span>
            )}
          </div>
        </div>
      </div>
      {warnings.length > 0 && (
        <ul className="jsonish-warnings" data-testid={`${props.testId}-warnings`}>
          {warnings.map((w) => <li key={w}>⚠ {w}</li>)}
        </ul>
      )}
    </div>
  );
}

// ── Article pages ───────────────────────────────────────────────────────────

export function JsonishArticlePanel({
  toolId,
  preset,
  initialInput,
  examples = [],
}: {
  toolId: 'fix-json' | 'json-to-code';
  preset?: FixJsonPreset & JsonToCodePreset;
  initialInput?: string;
  examples?: ToolExample[];
}) {
  // Loading an example remounts the panel with that input, keeping the panel's own state model.
  const [loaded, setLoaded] = useState<{ input?: string; n: number }>({ input: initialInput, n: 0 });
  const load = (i: number) => {
    setLoaded((prev) => ({ input: examples[i].input, n: prev.n + 1 }));
    track('example_loaded', { tool_id: toolId, tool_category: 'conversion', surface: 'tool_page', example_index: i });
  };
  return (
    <section className="article-jsonish" aria-label={toolId === 'fix-json' ? 'Fix JSON' : 'JSON to Code Literal'}>
      {examples.length > 0 && (
        <div className="article-tool-examples" role="group" aria-label="Load an example">
          <span className="article-tool-examples-label">Try an example:</span>
          {examples.map((ex, i) => (
            <button key={ex.label} type="button" className="article-tool-example" data-testid="article-tool-example" onClick={() => load(i)}>
              {ex.label}
            </button>
          ))}
        </div>
      )}
      {toolId === 'fix-json' ? (
        <FixJsonPanel key={loaded.n} standalone preset={{ dialect: preset?.dialect }} initialInput={loaded.input} />
      ) : (
        <JsonToCodePanel
          key={loaded.n}
          standalone
          preset={{ target: preset?.target, stringLanguage: preset?.stringLanguage }}
          initialInput={loaded.input}
        />
      )}
    </section>
  );
}
