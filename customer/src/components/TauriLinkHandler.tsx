'use client';

import { useEffect } from 'react';
import { isTauriApp } from '../lib/tauriAuth';
import { normalizeRoutePath } from '../lib/tauriNav';

export function TauriLinkHandler() {
  useEffect(() => {
    if (!isTauriApp() || typeof document === 'undefined') return;

    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;

      if (anchor.hasAttribute('download')) return;
      const targetAttr = anchor.getAttribute('target');
      if (targetAttr && targetAttr !== '_self') return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#')) return;
      if (
        rawHref.startsWith('mailto:') ||
        rawHref.startsWith('tel:') ||
        rawHref.startsWith('javascript:') ||
        rawHref.startsWith('blob:') ||
        rawHref.startsWith('data:')
      ) {
        return;
      }

      try {
        const resolved = new URL(anchor.href, window.location.href);
        if (resolved.origin !== window.location.origin) return;
        const nextUrl = normalizeRoutePath(`${resolved.pathname}${resolved.search}${resolved.hash}`);
        e.preventDefault();
        e.stopPropagation();
        window.location.assign(nextUrl);
      } catch {}
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
    };
  }, []);

  return null;
}
