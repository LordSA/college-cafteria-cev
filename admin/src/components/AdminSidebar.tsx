'use client';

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

  return (
    <>
      <aside className="hidden md:flex w-20 bg-white border-r border-stone-200/80 flex-col items-center justify-between py-6 px-3 flex-shrink-0 z-30 select-none min-h-screen sticky top-0 h-screen print:hidden">
        <div className="flex flex-col items-center gap-6 min-h-0 w-full">
          <Link href={role === 'staff' ? '/staff' : role === 'printer' ? '/printer' : '/'} className="flex flex-col items-center gap-1.5 group shrink-0">
            <div className="flex h-10 w-10 items-center justify-center transition-transform duration-200 group-hover:scale-105">
              <img src="/logo/logo_clr.svg" alt="Cafeteria Logo" className="h-8 w-8 object-contain" />
            </div>
          </Link>

          <nav className="flex flex-col items-center gap-2.5 overflow-y-auto no-scrollbar py-1 w-full">
            {visibleLinks.map((link) => {
              const Icon = link.icon;
              const isActive = isLinkActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  title={link.label}
                  className={`flex shrink-0 items-center justify-center transition-all duration-200 ease-out active:scale-95 ${isActive
                    ? 'h-12 w-12 rounded-2xl bg-[#fff1ea] text-[#FF5200] border border-[#FF5200]/25 shadow-sm font-bold'
                    : 'h-10 w-10 rounded-2xl text-stone-500 hover:text-stone-900 hover:bg-stone-100'
                    }`}
                >
                  <Icon className={`h-5 w-5 transition-transform duration-200 ${isActive ? 'stroke-[2.5] scale-105' : 'stroke-2'}`} />
                </Link>
              );
            })}
          </nav>
        </div>

        {role && role !== 'staff' && (
          <div className="flex flex-col items-center gap-3 pt-2 shrink-0">
            <button
              onClick={signOut}
              title="Sign Out"
              className="flex h-10 w-10 items-center justify-center rounded-2xl text-stone-500 hover:text-[#D94A43] hover:bg-red-50 transition-all duration-200 active:scale-95"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </aside>

      <div className="md:hidden fixed bottom-3 left-3 right-3 z-50 pointer-events-none safe-area-bottom print:hidden">
        <nav className="pointer-events-auto rounded-full bg-white/95 backdrop-blur-xl border border-stone-200/80 shadow-[0_12px_40px_rgba(0,0,0,0.12)] p-1.5 transition-all duration-200">
          <div className="w-full overflow-x-auto no-scrollbar">
            <div className="flex w-max min-w-full items-center justify-around gap-1 mx-auto">
              {visibleLinks.map((link) => {
                const Icon = link.icon;
                const isActive = isLinkActive(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`flex flex-col items-center justify-center min-w-[60px] py-1.5 px-2.5 rounded-full transition-all duration-200 ease-out active:scale-90 ${isActive
                      ? 'bg-[#fff1ea] text-[#FF5200] font-bold shadow-2xs border border-[#FF5200]/20'
                      : 'text-stone-500 hover:text-stone-900 hover:bg-stone-100/70'
                      }`}
                  >
                    <Icon className={`h-4.5 w-4.5 transition-transform duration-200 ${isActive ? 'scale-105 text-[#FF5200]' : ''}`} />
                    <span className={`text-[10px] tracking-tight mt-0.5 truncate max-w-[64px] ${isActive ? 'font-bold text-[#FF5200]' : 'font-medium'}`}>
                      {link.shortLabel}
                    </span>
                  </Link>
                );
              })}

              {role && role !== 'staff' && (
                <button
                  type="button"
                  onClick={signOut}
                  title="Sign Out"
                  className="flex flex-col items-center justify-center min-w-[60px] py-1.5 px-2.5 rounded-full text-stone-500 hover:text-[#D94A43] hover:bg-red-50 transition-all duration-200 active:scale-90"
                >
                  <LogOut className="h-4.5 w-4.5" />
                  <span className="text-[10px] font-medium tracking-tight mt-0.5 truncate max-w-[64px]">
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
