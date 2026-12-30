'use client';

import { usePathname } from 'next/navigation';
import { AdminSidebar } from './AdminSidebar';
import { useAdminAuth } from '../context/AdminAuthContext';

const NO_SIDEBAR_ROUTES = new Set([
  '/login',
  '/forgot-password',
  '/reset-password',
  '/unauthorized',
]);

export function AdminAppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { adminUser, isUnauthorized, loading } = useAdminAuth();

  const normalized = (pathname || '/').replace(/\/+$/, '') || '/';
  const isNoSidebarRoute = NO_SIDEBAR_ROUTES.has(normalized);
  const showSidebar = !isNoSidebarRoute && (loading || Boolean(adminUser && !isUnauthorized));

  if (!showSidebar) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[#fafaf9] text-[#1c1917] flex flex-col md:flex-row select-none print:block print:min-h-0 print:bg-white">
      <AdminSidebar />
      <div className="flex-1 min-w-0 flex flex-col print:block">{children}</div>
    </div>
  );
}
