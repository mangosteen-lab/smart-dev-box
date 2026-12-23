/**
 * Privacy-preserving analytics for Google Analytics 4.
 *
 * Only the predefined events and parameters below can be sent, and every
 * parameter value must be a short identifier (tool id, category, operation,
 * error category) or a small integer. Free text — pasted input, generated
 * output, tokens, passwords, clipboard content, exception messages — can never
 * pass validation, so it is dropped instead of being transmitted.
 *
 * Calls are no-ops on the server, during tests (no window), when the user has
 * enabled Global Privacy Control, and for identical events repeated within
 * DEDUPE_WINDOW_MS (re-renders, debounced re-runs, double clicks).
 */

export const ANALYTICS_EVENTS = [
  'tool_run',
  'tool_success',
  'tool_error',
  'copy_result',
  'download_result',
  'auto_detect_success',
  'auto_detect_failure',
  'example_loaded',
  'related_tool_click',
] as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

export type ErrorCategory =
  | 'empty_input'
  | 'invalid_input'
  | 'unsupported_input'
  | 'unknown_tool'
  | 'runtime_exception';

/** Where in the UI the event happened. */
export type AnalyticsSurface =
  | 'home'
  | 'tool_page'
  | 'category_page'
  | 'command_palette'
  | 'sidebar'
  | 'detection_bar'
  | 'keyboard'
  | 'ai_router'
  | 'split_view'
  | 'panel';

export interface AnalyticsParams {
  /** Built-in tool id, or "custom_plugin" for user plugins. */
  tool_id?: string;
  tool_category?: string;
  /** e.g. "decode", "encode", "format", "convert". */
  operation?: string;
  error_category?: ErrorCategory;
  surface?: AnalyticsSurface;
  /** Destination tool page slug for related_tool_click. */
  target_tool?: string;
  /** Example position (0-based) for example_loaded. */
  example_index?: number;
  /** Number of detection candidates (capped) for auto_detect_*. */
  candidate_count?: number;
}

const ALLOWED_PARAMS: ReadonlyArray<keyof AnalyticsParams> = [
  'tool_id',
  'tool_category',
  'operation',
  'error_category',
  'surface',
  'target_tool',
  'example_index',
  'candidate_count',
];

/** Identifier-shaped strings only: no spaces, quotes, braces or long values. */
const SAFE_STRING = /^[a-z0-9][a-z0-9_./-]{0,63}$/i;
const MAX_INT = 1000;
export const DEDUPE_WINDOW_MS = 2000;

/** Returns only the allowed, identifier-shaped parameters; everything else is dropped. */
export function sanitizeParams(params: Record<string, unknown>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const key of ALLOWED_PARAMS) {
    const value = params[key];
    if (typeof value === 'string') {
      const v = value.toLowerCase();
      if (SAFE_STRING.test(v)) out[key] = v;
    } else if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
      out[key] = Math.min(value, MAX_INT);
    }
  }
  return out;
}

const lastSent = new Map<string, number>();

/** Clears dedupe state (tests only). */
export function resetAnalyticsForTests() {
  lastSent.clear();
}

type GtagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };

function privacySignalSet(): boolean {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { globalPrivacyControl?: boolean }) : undefined;
  return nav?.globalPrivacyControl === true;
}

/**
 * Sends one analytics event. Returns true if it was queued for sending.
 * Unknown event names and unsafe parameter values are silently dropped.
 */
export function track(event: AnalyticsEvent, params: AnalyticsParams = {}, now = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  if (!(ANALYTICS_EVENTS as readonly string[]).includes(event)) return false;
  if (privacySignalSet()) return false;

  const clean = sanitizeParams(params as Record<string, unknown>);
  const key = `${event}:${JSON.stringify(clean)}`;
  const prev = lastSent.get(key);
  if (prev !== undefined && now - prev < DEDUPE_WINDOW_MS) return false;
  lastSent.set(key, now);
  if (lastSent.size > 200) lastSent.delete(lastSent.keys().next().value as string);

  const w = window as GtagWindow;
  // Same stub as the GA snippet, so events fired before gtag.js loads are queued.
  w.dataLayer = w.dataLayer || [];
  if (typeof w.gtag !== 'function') {
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
  }
  w.gtag('event', event, clean);
  return true;
}

/** Maps a tool result to a coarse error category without inspecting user data. */
export function errorCategoryFor(opts: { error?: string; thrown?: boolean; emptyInput?: boolean }): ErrorCategory {
  if (opts.emptyInput) return 'empty_input';
  if (opts.thrown) return 'runtime_exception';
  const msg = opts.error ?? '';
  if (/^unknown tool/i.test(msg)) return 'unknown_tool';
  if (/not supported|unsupported|requires a (newer|modern) browser|not available in this browser/i.test(msg)) return 'unsupported_input';
  return 'invalid_input';
}

/** Coarse operation type derived from a tool id ("gzip-decompress" → "decompress"). */
export function operationFor(toolId: string): string {
  const m = toolId.match(/(decompress|compress|decode|encode|unescape|escape|unserialize|serialize|format|beautif|minif|validat|generat|inspect|pars|convert|-to-)/i);
  if (!m) return 'other';
  const op = m[1].toLowerCase();
  const map: Record<string, string> = { beautif: 'format', minif: 'minify', validat: 'validate', generat: 'generate', pars: 'parse', '-to-': 'convert' };
  return map[op] ?? op;
}
