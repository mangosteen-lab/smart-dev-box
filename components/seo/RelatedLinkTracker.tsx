'use client';

import { useEffect } from 'react';
import { track } from '@/lib/analytics';

/**
 * Reports related_tool_click for server-rendered links marked with
 * data-related-tool="<target slug>" (and optionally data-related-source).
 * One delegated listener keeps the links themselves plain, crawlable <a> tags.
 */
export function RelatedLinkTracker({ surface = 'tool_page' }: { surface?: 'tool_page' | 'category_page' | 'home' }) {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[data-related-tool]');
      if (!link) return;
      track('related_tool_click', {
        target_tool: link.getAttribute('data-related-tool') ?? undefined,
        tool_id: link.getAttribute('data-related-source') ?? undefined,
        surface,
      });
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, [surface]);
  return null;
}
