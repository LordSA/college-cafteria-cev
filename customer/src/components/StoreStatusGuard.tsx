'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useStoreStatus } from '../context/StoreStatusContext';
import { CanteenClosedView } from './CanteenClosedView';
import { CustomerLoadingScreen } from './CustomerLoadingScreen';

const EXEMPT_PATHS = [
  '/download',
  '/support',
  '/settings',
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/closed',
];

export function StoreStatusGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isOpen, loading } = useStoreStatus();

  if (pathname.startsWith('/pay') || pathname.startsWith('/download')) {
    return <>{children}</>;
  }

  const normalizedPath = (pathname || '/').replace(/\/+$/, '') || '/';

  if (loading && normalizedPath === '/') {
    return <CustomerLoadingScreen />;
  }

  if (!loading && !isOpen) {
    const isExempt =
      EXEMPT_PATHS.includes(pathname) ||
      pathname.startsWith('/orders') ||
      pathname.startsWith('/support');

    if (!isExempt) {
      return <CanteenClosedView />;
    }
  }

  return <>{children}</>;
}
