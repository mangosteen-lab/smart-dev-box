/** A parse error that knows where it happened. Line and column are 1-based. */
export class JsonishError extends Error {
  readonly line: number;
  readonly column: number;
  readonly offset: number;
  readonly reason: string;

  constructor(reason: string, src: string, offset: number) {
    const { line, column } = lineCol(src, offset);
    super(`Line ${line}, column ${column}: ${reason}`);
    this.name = 'JsonishError';
    this.reason = reason;
    this.line = line;
    this.column = column;
    this.offset = offset;
  }
}

/** One linear scan; fine for a single error. Use `LineIndex` for many lookups. */
export function lineCol(src: string, offset: number): { line: number; column: number } {
  return new LineIndex(src).at(offset);
}

/** Line starts built once, then binary-searched for each lookup. */
export class LineIndex {
  private starts: number[] | null = null;

  constructor(private src: string) {}

  at(offset: number): { line: number; column: number } {
    if (!this.starts) {
      this.starts = [0];
      for (let i = 0; i < this.src.length; i++) {
        if (this.src.charCodeAt(i) === 10) this.starts.push(i + 1);
      }
    }
    const pos = Math.max(0, Math.min(offset, this.src.length));
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: pos - this.starts[lo] + 1 };
  }
}

export interface JsonishWarning {
  message: string;
  line?: number;
  column?: number;
}

/** Collects warnings, capping the list so a 5 MB input can't flood the UI. */
export class WarningSink {
  readonly items: JsonishWarning[] = [];
  private seen = new Set<string>();
  private dropped = 0;
  private index: LineIndex;

  constructor(src: string, private limit = 50) {
    this.index = new LineIndex(src);
  }

  add(message: string, offset?: number) {
    // One entry per distinct message keeps repeated ambiguities readable.
    if (this.seen.has(message)) return;
    this.seen.add(message);
    if (this.items.length >= this.limit) {
      this.dropped++;
      return;
    }
    if (offset === undefined) {
      this.items.push({ message });
    } else {
      const { line, column } = this.index.at(offset);
      this.items.push({ message, line, column });
    }
  }

  finish(): JsonishWarning[] {
    if (this.dropped > 0) {
      this.items.push({ message: `${this.dropped} more warning(s) not shown` });
    }
    return this.items;
  }
}
