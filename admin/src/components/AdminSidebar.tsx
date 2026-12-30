'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Timer,
  ListTodo,
  ListCollapse,
  Terminal,
  Printer,
  LogOut,
  QrCode,
  FileCheck,
  LifeBuoy,
  Settings,
  Landmark,
  Wallet,
} from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';

export function AdminSidebar() {
  const pathname = usePathname();
  const {
    signOut,
    role,
    canAccessDashboard,
    canManageOrders,
    canScanQr,
    canAccessDeveloper,
    isPrinter,
  } = useAdminAuth();

  const allLinks = [
    { label: 'Home', shortLabel: 'Home', href: '/staff', icon: Home, show: role === 'staff' },
    { label: 'Dashboard', shortLabel: 'Dashboard', href: '/', icon: Home, show: role === 'admin' || (role === 'developer' && canAccessDashboard) },
    { label: 'Orders Queue', shortLabel: 'Orders', href: '/orders', icon: Timer, show: role === 'developer' && canManageOrders },
    { label: 'Financials', shortLabel: 'Financial', href: '/financial', icon: Landmark, show: role === 'developer' },
    { label: 'Wallet Recharge', shortLabel: 'Recharge', href: '/recharge', icon: Wallet, show: role === 'recharge' || role === 'admin' || role === 'developer' },
    { label: role === 'staff' ? 'Scan' : 'QR Scanner', shortLabel: role === 'staff' ? 'Scan' : 'Scanner', href: '/scan', icon: QrCode, show: role === 'admin' || role === 'staff' || (canScanQr && !isPrinter) },
    { label: 'Inventory', shortLabel: 'Inventory', href: '/inventory', icon: ListTodo, show: role === 'staff' || role === 'developer' },
    { label: 'Menu Management', shortLabel: 'Menu', href: '/menu', icon: ListCollapse, show: role === 'admin' || role === 'developer' },
    { label: 'Teacher Management', shortLabel: 'Teachers', href: '/staff-requests', icon: FileCheck, show: role === 'admin' || role === 'developer' },
    { label: 'Printer Kiosk', shortLabel: 'Printer', href: '/printer', icon: Printer, show: role === 'printer' || (isPrinter && role !== 'admin' && role !== 'staff') },
    { label: 'Printer Settings', shortLabel: 'Settings', href: '/printer/settings', icon: Settings, show: role === 'printer' },
    { label: 'Developer', shortLabel: 'Developer', href: '/developer', icon: Terminal, show: role === 'developer' && canAccessDeveloper },
    { label: 'Support Desk', shortLabel: 'Support', href: '/support', icon: LifeBuoy, show: role === 'developer' },
  ];

  const visibleLinks = allLinks.filter((l) => l.show);

  const isLinkActive = (href: string) => {
    const clean = pathname.replace(/\/+$/, '') || '/';
    if (href === '/' || href === '/staff' || href === '/printer') {
      return clean === href;
    }
    return clean.startsWith(href);
  };

  const activeIndex = visibleLinks.findIndex((link) => isLinkActive(link.href));
  const hasActive = activeIndex !== -1;
  const hasSignOut = Boolean(role && role !== 'staff');
  const totalMobileSlots = visibleLinks.length + (hasSignOut ? 1 : 0);
  const useScrollableMobileRow = totalMobileSlots > 5;
  const desktopActiveRef = useRef<HTMLAnchorElement | null>(null);
  const mobileActiveRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (!hasActive) return;
    desktopActiveRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
    mobileActiveRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [activeIndex, hasActive]);

  return (
    <>
      <aside className="hidden md:flex w-20 bg-white border-r border-stone-200/80 flex-col items-center justify-between py-6 px-3 flex-shrink-0 z-30 select-none min-h-screen sticky top-0 h-screen print:hidden">
        <div className="flex flex-col items-center gap-5 min-h-0 w-full flex-1">
          <Link href={role === 'staff' ? '/staff' : role === 'printer' ? '/printer' : '/'} className="flex flex-col items-center gap-1.5 group shrink-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-105">
              <img src="/logo/logo_clr.svg" alt="Cafeteria Logo" className="h-8 w-8 object-contain" />
            </div>
          </Link>

          <nav className="w-full overflow-y-auto no-scrollbar py-1">
            <div
              className="relative grid w-12 mx-auto"
              style={{ gridTemplateRows: `repeat(${visibleLinks.length}, 3.25rem)` }}
            >
              {hasActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-0 right-0 flex items-center justify-center will-change-transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    height: '3.25rem',
                    transform: `translate3d(0, ${activeIndex * 100}%, 0)`,
                  }}
                >
                  <span className="h-11 w-11 rounded-full bg-[#FF5200]/15 border border-[#FF5200]/25 shadow-sm" />
                </span>
              )}

              {visibleLinks.map((link, idx) => {
                const Icon = link.icon;
                const isActive = idx === activeIndex;
                return (
                  <Link
                    key={link.href}
                    ref={isActive ? desktopActiveRef : undefined}
                    href={link.href}
                    title={link.label}
                    className={`relative z-10 m-auto flex h-11 w-11 items-center justify-center rounded-full transition-all duration-200 active:scale-90 ${isActive
                      ? 'text-[#FF5200] font-bold'
                      : 'text-stone-500 [@media(hover:hover)]:hover:bg-[#FF5200]/[0.06] hover:text-stone-900'
                      }`}
                  >
                    <Icon
                      className={`h-5 w-5 transition-transform duration-300 ${isActive ? 'scale-110 text-[#FF5200]' : 'text-stone-500'
                        }`}
                    />
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>

        {hasSignOut && (
          <div className="flex flex-col items-center gap-3 pt-2 shrink-0">
            <button
              onClick={signOut}
              title="Sign Out"
              className="flex h-11 w-11 items-center justify-center rounded-full text-stone-500 hover:text-[#D94A43] hover:bg-red-50 transition-all duration-200 active:scale-90"
            >
              <LogOut className="h-4.5 w-4.5" />
            </button>
          </div>
        )}
      </aside>

      <div className="md:hidden fixed bottom-3 left-3 right-3 z-50 max-w-lg mx-auto pointer-events-none safe-area-bottom print:hidden">
        <nav className="pointer-events-auto rounded-full bg-white/95 backdrop-blur-xl border border-black/[0.06] shadow-[0_12px_40px_rgba(0,0,0,0.12)] p-1.5 transition-all duration-200">
          <div className="w-full overflow-x-auto no-scrollbar">
            <div
              className={useScrollableMobileRow ? 'relative flex w-max min-w-full items-center' : 'relative grid items-center'}
              style={!useScrollableMobileRow ? { gridTemplateColumns: `repeat(${totalMobileSlots}, minmax(0, 1fr))` } : undefined}
            >
              {hasActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-full bg-[#FF5200]/15 border border-[#FF5200]/25 shadow-sm will-change-transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={
                    useScrollableMobileRow
                      ? { width: '4.25rem', transform: `translate3d(calc(${activeIndex} * 4.25rem), 0, 0)` }
                      : { width: `${100 / Math.max(1, totalMobileSlots)}%`, transform: `translate3d(${activeIndex * 100}%, 0, 0)` }
                  }
                />
              )}

              {visibleLinks.map((link, idx) => {
                const Icon = link.icon;
                const isActive = idx === activeIndex;
                return (
                  <Link
                    key={link.href}
                    ref={isActive ? mobileActiveRef : undefined}
                    href={link.href}
                    className={`relative z-10 flex flex-col items-center justify-center py-2 px-2 rounded-full transition-all duration-200 active:scale-90 ${useScrollableMobileRow ? 'w-[4.25rem] flex-shrink-0' : ''
                      } ${isActive
                        ? 'text-[#FF5200] font-bold'
                        : 'text-stone-500 [@media(hover:hover)]:hover:bg-[#FF5200]/[0.06] hover:text-stone-900 font-medium'
                      }`}
                  >
                    <Icon
                      className={`h-5 w-5 transition-transform duration-300 ${isActive ? 'scale-110 text-[#FF5200]' : 'text-stone-500'
                        }`}
                    />
                    <span className={`text-[10px] mt-1 tracking-tight truncate max-w-[60px] transition-colors duration-200 ${isActive ? 'font-bold text-[#FF5200]' : ''}`}>
                      {link.shortLabel}
                    </span>
                  </Link>
                );
              })}

              {hasSignOut && (
                <button
                  type="button"
                  onClick={signOut}
                  title="Sign Out"
                  className={`relative z-10 flex flex-col items-center justify-center py-2 px-2 rounded-full text-stone-500 hover:text-[#D94A43] hover:bg-red-50 transition-all duration-200 active:scale-90 ${useScrollableMobileRow ? 'w-[4.25rem] flex-shrink-0' : ''
                    }`}
                >
                  <LogOut className="h-5 w-5" />
                  <span className="text-[10px] font-medium tracking-tight mt-1 truncate max-w-[60px]">
                    Sign Out
                  </span>
                </button>
              )}
            </div>
          </div>
        </nav>
      </div>
    </>
  );
}
