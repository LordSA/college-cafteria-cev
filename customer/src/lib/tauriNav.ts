import { isTauriApp } from './tauriAuth';

export function normalizeRoutePath(href: string): string {
  const trimmed = href.trim();
  if (!trimmed) return '/';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  const qIdx = trimmed.indexOf('?');
  const hIdx = trimmed.indexOf('#');
  let splitIdx = trimmed.length;
  if (qIdx !== -1 && hIdx !== -1) splitIdx = Math.min(qIdx, hIdx);
  else if (qIdx !== -1) splitIdx = qIdx;
  else if (hIdx !== -1) splitIdx = hIdx;
  const pathPart = trimmed.slice(0, splitIdx) || '/';
  const suffix = trimmed.slice(splitIdx);
  if (pathPart === '/' || pathPart.endsWith('/')) {
    return `${pathPart}${suffix}`;
  }
  return `${pathPart}/${suffix}`;
}

export function navigateApp(
  router: { push: (url: string) => void; replace?: (url: string) => void },
  href: string,
  mode: 'push' | 'replace' = 'push'
): void {
  const normalized = normalizeRoutePath(href);
  if (isTauriApp() && typeof window !== 'undefined') {
    if (mode === 'replace') {
      window.location.replace(normalized);
    } else {
      window.location.assign(normalized);
    }
    return;
  }
  if (mode === 'replace' && router.replace) {
    router.replace(normalized);
  } else {
    router.push(normalized);
  }
}
