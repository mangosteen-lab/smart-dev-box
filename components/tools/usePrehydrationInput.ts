import { useEffect, type RefObject } from 'react';

/**
 * Server-rendered textareas accept typing and pastes before React hydrates,
 * but those edits never reach onChange. On mount, hand any such text to
 * `apply` so it is not silently ignored.
 */
export function usePrehydrationInput(
  ref: RefObject<HTMLTextAreaElement | null>,
  current: string,
  apply: (value: string) => void,
): void {
  useEffect(() => {
    const domValue = ref.current?.value;
    // Empty means nothing was typed; don't let it overwrite state restored from storage.
    if (domValue && domValue !== current) apply(domValue);
    // Mount only: later edits go through onChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
