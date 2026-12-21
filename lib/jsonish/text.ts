/** Deepest nesting any parser accepts; keeps recursion well inside browser stack limits. */
export const MAX_DEPTH = 1000;

const LETTER = /\p{L}/u;

export function isIdentStart(c: string): boolean {
  if (!c) return false;
  const code = c.charCodeAt(0);
  return (
    (code >= 97 && code <= 122) ||
    (code >= 65 && code <= 90) ||
    code === 95 ||
    code === 36 ||
    (code > 127 && LETTER.test(c))
  );
}

export function isIdentPart(c: string): boolean {
  if (!c) return false;
  const code = c.charCodeAt(0);
  return isIdentStart(c) || (code >= 48 && code <= 57);
}

export function describeChar(c: string | undefined): string {
  if (!c) return 'end of input';
  if (c === '\n') return 'a line break';
  if (c.trim() === '') return 'whitespace';
  return `"${c}"`;
}

/** RFC 8259 number grammar, used to infer numbers from unquoted values. */
export const JSON_NUMBER = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/;
