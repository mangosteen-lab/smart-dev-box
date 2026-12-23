'use client';

import { useMemo, useRef, useState } from 'react';
import { usePrehydrationInput } from './usePrehydrationInput';
import { getToolById } from '@/lib/tools';
import type { ToolResult } from '@/lib/tools/types';
import type { ToolExample } from '@/lib/tools/seo-data';
import { track, errorCategoryFor } from '@/lib/analytics';
import { toolAnalyticsParams, trackToolOutcome } from '@/lib/tools/run-tracked';

type ArticleToolPanelProps = {
  toolId: string;
  title: string;
  /** Prefills the input, e.g. with the page's worked example. */
  initialInput?: string;
  /** One-click examples shown above the panel. */
  examples?: ToolExample[];
  /** When set, errors point the reader to the page's troubleshooting section. */
  troubleshootingAnchor?: string;
};

/** Extra inputs a tool needs besides the main text (passed as execute options). */
type OptionField = { key: string; label: string; placeholder?: string; defaultValue?: string; width?: string };

const OPTION_FIELDS: Record<string, OptionField[]> = {
  'regex-tester': [
    { key: 'pattern', label: 'Pattern', placeholder: 'e.g. \\b[\\w.+-]+@[\\w-]+\\.[\\w.]+\\b' },
    { key: 'flags', label: 'Flags', placeholder: 'g', defaultValue: 'g', width: '5.5rem' },
  ],
  'jsonpath-evaluator': [
    { key: 'path', label: 'JSONPath', placeholder: '$.store.book[*].title', defaultValue: '$' },
  ],
};

const ACTION_GROUPS: Record<string, string[]> = {
  'base64-decode': ['base64-decode', 'base64-encode'],
  'base64-encode': ['base64-encode', 'base64-decode'],
  'jwt-inspector': ['jwt-inspector', 'jwt-encoder'],
  'jwt-encoder': ['jwt-encoder', 'jwt-inspector'],
  'url-decode': ['url-decode', 'url-encode', 'url-parser'],
  'url-encode': ['url-encode', 'url-decode', 'url-parser'],
  'url-parser': ['url-parser', 'url-decode', 'url-encode'],
  'html-decode': ['html-decode', 'html-encode'],
  'html-encode': ['html-encode', 'html-decode'],
  'hex-to-ascii': ['hex-to-ascii', 'ascii-to-hex'],
  'ascii-to-hex': ['ascii-to-hex', 'hex-to-ascii'],
  'base32-decode': ['base32-decode', 'base32-encode'],
  'base32-encode': ['base32-encode', 'base32-decode'],
  'lz-string-decompress': ['lz-string-decompress', 'lz-string-compress'],
  'lz-string-compress': ['lz-string-compress', 'lz-string-decompress'],
  'backslash-unescape': ['backslash-unescape', 'backslash-escape'],
  'backslash-escape': ['backslash-escape', 'backslash-unescape'],
  'json-to-yaml': ['json-to-yaml', 'yaml-to-json'],
  'yaml-to-json': ['yaml-to-json', 'json-to-yaml'],
  'json-to-xml': ['json-to-xml', 'xml-to-json'],
  'xml-to-json': ['xml-to-json', 'json-to-xml'],
  'json-escape': ['json-escape', 'json-unescape'],
  'json-unescape': ['json-unescape', 'json-escape'],
  'seconds-to-hms': ['seconds-to-hms', 'hms-to-seconds'],
  'hms-to-seconds': ['hms-to-seconds', 'seconds-to-hms'],
  'decimal-to-roman': ['decimal-to-roman', 'roman-to-decimal'],
  'roman-to-decimal': ['roman-to-decimal', 'decimal-to-roman'],
  'xml-formatter': ['xml-formatter', 'xml-minify'],
  'xml-minify': ['xml-minify', 'xml-formatter'],
  'css-beautifier': ['css-beautifier', 'css-minify'],
  'css-minify': ['css-minify', 'css-beautifier'],
  'js-beautifier': ['js-beautifier', 'js-minifier', 'js-validate'],
  'js-minifier': ['js-minifier', 'js-beautifier', 'js-validate'],
  'js-validate': ['js-validate', 'js-beautifier', 'js-minifier'],
  'gzip-decompress': ['gzip-decompress', 'gzip-compress', 'zlib-compress', 'deflate-compress'],
  'gzip-compress': ['gzip-compress', 'gzip-decompress', 'zlib-compress', 'deflate-compress'],
  'zlib-compress': ['zlib-compress', 'gzip-decompress', 'gzip-compress', 'deflate-compress'],
  'deflate-compress': ['deflate-compress', 'gzip-decompress', 'gzip-compress', 'zlib-compress'],
  'plantuml-decode': ['plantuml-decode', 'plantuml-encode'],
  'plantuml-encode': ['plantuml-encode', 'plantuml-decode'],
  'kroki-decode': ['kroki-decode', 'kroki-encode'],
  'kroki-encode': ['kroki-encode', 'kroki-decode'],
  'mermaid-live-decode': ['mermaid-live-decode', 'mermaid-live-encode'],
  'mermaid-live-encode': ['mermaid-live-encode', 'mermaid-live-decode'],
  'drawio-decode': ['drawio-decode', 'drawio-encode'],
  'drawio-encode': ['drawio-encode', 'drawio-decode'],
  'saml-decode': ['saml-decode', 'saml-encode'],
  'saml-encode': ['saml-encode', 'saml-decode'],
  'php-unserialize': ['php-unserialize', 'php-serialize'],
  'php-serialize': ['php-serialize', 'php-unserialize'],
  'otp-migration-decode': ['otp-migration-decode', 'otp-migration-encode'],
  'otp-migration-encode': ['otp-migration-encode', 'otp-migration-decode'],
  'msgpack-decode': ['msgpack-decode', 'msgpack-encode'],
  'msgpack-encode': ['msgpack-encode', 'msgpack-decode'],
  'cbor-decode': ['cbor-decode', 'cbor-encode'],
  'cbor-encode': ['cbor-encode', 'cbor-decode'],
  'bson-decode': ['bson-decode', 'bson-encode'],
  'bson-encode': ['bson-encode', 'bson-decode'],
  'base58-decode': ['base58-decode', 'base58-encode'],
  'base58-encode': ['base58-encode', 'base58-decode'],
  'base45-decode': ['base45-decode', 'base45-encode'],
  'base45-encode': ['base45-encode', 'base45-decode'],
  'ascii85-decode': ['ascii85-decode', 'ascii85-encode'],
  'ascii85-encode': ['ascii85-encode', 'ascii85-decode'],
  'z85-decode': ['z85-decode', 'z85-encode'],
  'z85-encode': ['z85-encode', 'z85-decode'],
  'base91-decode': ['base91-decode', 'base91-encode'],
  'base91-encode': ['base91-encode', 'base91-decode'],
  'quoted-printable-decode': ['quoted-printable-decode', 'quoted-printable-encode'],
  'quoted-printable-encode': ['quoted-printable-encode', 'quoted-printable-decode'],
  'mime-header-decode': ['mime-header-decode', 'mime-header-encode'],
  'mime-header-encode': ['mime-header-encode', 'mime-header-decode'],
  'sourcemap-decode': ['sourcemap-decode', 'vlq-encode'],
  'vlq-encode': ['vlq-encode', 'sourcemap-decode'],
};

const UNSUPPORTED_ARTICLE_TOOL_IDS = new Set([
  'qr-code',
  'hmac-generator',
  'uuid-generator',
  'ulid-generator',
  'random-string',
  'random-password',
  'lorem-ipsum',
  'random-number',
  'random-ip',
  'random-mac',
  'nanoid-generator',
]);

const ALLOW_EMPTY_INPUT = new Set(['http-status-reference']);

function getArticleActions(toolId: string) {
  const ids = ACTION_GROUPS[toolId] ?? [toolId];
  return ids
    .filter((id) => !UNSUPPORTED_ARTICLE_TOOL_IDS.has(id))
    .map((id) => {
      const tool = getToolById(id);
      return tool ? { id, name: tool.name } : null;
    })
    .filter(Boolean) as Array<{ id: string; name: string }>;
}

function getPlaceholder(toolName: string) {
  if (/Base64 Decode/i.test(toolName)) return 'Paste Base64 here...';
  if (/Base64 Encode/i.test(toolName)) return 'Paste text to encode...';
  if (/JWT Encoder/i.test(toolName)) return 'Paste a JSON payload here...';
  if (/JWT/i.test(toolName)) return 'Paste a JWT token here...';
  if (/JSON/i.test(toolName)) return 'Paste JSON here...';
  if (/YAML/i.test(toolName)) return 'Paste YAML here...';
  if (/XML/i.test(toolName)) return 'Paste XML here...';
  if (/URL/i.test(toolName)) return 'Paste a URL or URL-encoded text here...';
  if (/HTML/i.test(toolName)) return 'Paste HTML here...';
  if (/CSS/i.test(toolName)) return 'Paste CSS here...';
  if (/SQL/i.test(toolName)) return 'Paste SQL here...';
  if (/Gzip|Zlib|Deflate|Brotli|LZ4|Snappy/i.test(toolName)) return /Compress \(/i.test(toolName) ? 'Paste text to compress...' : 'Paste Base64 or hex data here...';
  if (/MessagePack|CBOR|BSON|Protobuf|Pickle|Java Serialized/i.test(toolName)) return /^JSON to/i.test(toolName) ? 'Paste JSON here...' : 'Paste Base64 or hex bytes here...';
  return 'Paste input here...';
}

function getResultText(result: ToolResult | null) {
  if (!result || result.outputEncoding === 'base64') return '';
  return result.output;
}

function getDetectedActionId(
  value: string,
  actions: Array<{ id: string; name: string }>,
  fallbackToolId: string,
) {
  if (!value.trim()) return fallbackToolId;

  let best: { id: string; confidence: number } | null = null;
  for (const action of actions) {
    try {
      const confidence = getToolById(action.id)?.detect(value) ?? 0;
      if (confidence > 0 && (!best || confidence > best.confidence)) {
        best = { id: action.id, confidence };
      }
    } catch {
      // Keep typing resilient if one detector rejects an intermediate value.
    }
  }
  if (best) return best.id;

  const hasBase64Pair = actions.some((action) => action.id === 'base64-decode')
    && actions.some((action) => action.id === 'base64-encode');
  if (hasBase64Pair) return 'base64-encode';

  return fallbackToolId;
}

export function ArticleToolPanel({ toolId, title, initialInput = '', examples = [], troubleshootingAnchor }: ArticleToolPanelProps) {
  const actions = useMemo(() => getArticleActions(toolId), [toolId]);
  const [activeToolId, setActiveToolId] = useState(toolId);
  const [input, setInput] = useState(initialInput);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [options, setOptions] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const f of OPTION_FIELDS[toolId] ?? []) if (f.defaultValue) initial[f.key] = f.defaultValue;
    return { ...initial, ...(examples[0]?.options ?? {}) };
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Called lazily from an effect, after handleInputChange below is defined.
  usePrehydrationInput(textareaRef, input, (value) => handleInputChange(value));

  if (actions.length === 0) return null;

  const activeTool = actions.find((action) => action.id === activeToolId) ?? actions[0];
  const activeToolName = activeTool.name;
  const hasOutput = Boolean(result?.output || result?.error);
  const optionFields = OPTION_FIELDS[activeTool.id] ?? [];

  const runTool = async (nextToolId = activeTool.id, value = input, opts = options) => {
    const nextTool = getToolById(nextToolId);
    if (!nextTool) {
      setResult({ output: '', error: `Unknown tool: ${nextToolId}` });
      return;
    }

    setActiveToolId(nextToolId);
    setCopied(false);
    const base = { ...toolAnalyticsParams(nextToolId), surface: 'tool_page' as const };

    if (!value.trim() && !ALLOW_EMPTY_INPUT.has(nextToolId)) {
      setResult({ output: '', error: 'Paste input first.' });
      track('tool_error', { ...base, error_category: 'empty_input' });
      return;
    }

    track('tool_run', base);
    try {
      const next = await nextTool.execute(value, opts);
      setResult(next);
      trackToolOutcome(nextToolId, 'tool_page', next);
    } catch (err) {
      setResult({
        output: '',
        error: err instanceof Error ? err.message : String(err),
      });
      track('tool_error', { ...base, error_category: errorCategoryFor({ thrown: true }) });
    }
  };

  const loadExample = (index: number) => {
    const ex = examples[index];
    if (!ex) return;
    const nextOptions = { ...options, ...(ex.options ?? {}) };
    setInput(ex.input);
    setOptions(nextOptions);
    track('example_loaded', { ...toolAnalyticsParams(ex.toolId ?? toolId), surface: 'tool_page', example_index: index });
    void runTool(ex.toolId ?? toolId, ex.input, nextOptions);
  };

  const handleInputChange = (value: string) => {
    setInput(value);
    setActiveToolId(getDetectedActionId(value, actions, toolId));
    setResult(null);
    setCopied(false);
  };

  const copyOutput = async () => {
    const text = getResultText(result);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
    track('copy_result', { ...toolAnalyticsParams(activeTool.id), surface: 'tool_page' });
  };

  return (
    <section className="article-tool-panel" data-testid="article-tool-panel" aria-label={title}>
      {examples.length > 0 && (
        <div className="article-tool-examples" role="group" aria-label="Load an example">
          <span className="article-tool-examples-label">Try an example:</span>
          {examples.map((ex, i) => (
            <button
              key={ex.label}
              type="button"
              className="article-tool-example"
              data-testid="article-tool-example"
              onClick={() => loadExample(i)}
            >
              {ex.label}
            </button>
          ))}
        </div>
      )}
      <div className="article-tool-header">
        <div className="article-tool-title">
          <span className="article-tool-dot" />
          <span>{activeToolName}</span>
        </div>
        <div className="article-tool-actions" role="group" aria-label="Tool actions">
          {actions.map((action) => {
            const selected = action.id === activeTool.id;
            return (
              <button
                key={action.id}
                type="button"
                className="article-tool-action"
                aria-pressed={selected}
                onClick={() => runTool(action.id)}
              >
                {action.name}
              </button>
            );
          })}
        </div>
      </div>

      {optionFields.length > 0 && (
        <div className="article-tool-options">
          {optionFields.map((f) => (
            <label key={f.key} className="article-tool-option" style={f.width ? { flex: `0 0 ${f.width}` } : undefined}>
              <span className="article-tool-pane-label">{f.label}</span>
              <input
                type="text"
                data-testid={`article-tool-option-${f.key}`}
                value={options[f.key] ?? ''}
                placeholder={f.placeholder}
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => {
                  setOptions({ ...options, [f.key]: e.target.value });
                  setResult(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runTool();
                  }
                }}
              />
            </label>
          ))}
        </div>
      )}

      <div className="article-tool-grid">
        <label className="article-tool-pane">
          <span className="article-tool-pane-label">input</span>
          <textarea
            ref={textareaRef}
            data-testid="article-tool-input"
            value={input}
            onChange={(event) => handleInputChange(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                runTool();
              }
            }}
            placeholder={getPlaceholder(activeToolName)}
            spellCheck={false}
          />
        </label>

        <div className="article-tool-pane article-tool-output-pane">
          <div className="article-tool-output-header">
            <span className="article-tool-pane-label">output</span>
            <div className="article-tool-output-actions">
              <button
                type="button"
                className="article-tool-copy"
                onClick={copyOutput}
                disabled={!getResultText(result)}
              >
                {copied ? 'copied' : 'copy'}
              </button>
            </div>
          </div>

          <div
            className={`article-tool-output ${result?.error ? 'is-error' : ''}`}
            data-testid="article-tool-output"
            aria-live="polite"
          >
            {!hasOutput && (
              <span className="article-tool-empty">
                {activeToolName} output appears here. Press a button above or Ctrl/Cmd+Enter.
              </span>
            )}
            {result?.error && (
              <span>
                {result.error}
                {troubleshootingAnchor && (
                  <>
                    {' '}
                    <a href={`#${troubleshootingAnchor}`} className="article-tool-help">See troubleshooting</a>
                  </>
                )}
              </span>
            )}
            {result && !result.error && result.outputEncoding === 'base64' && (
              <span>Binary output generated.</span>
            )}
            {result && !result.error && result.outputEncoding !== 'base64' && (
              <pre>{result.output}</pre>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
