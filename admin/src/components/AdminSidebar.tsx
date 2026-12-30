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
      <aside className="hidden md:flex w-20 bg-white border-r border-[#EEEEEE] flex-col items-center justify-between py-6 px-3 flex-shrink-0 z-30 select-none min-h-screen sticky top-0 h-screen print:hidden">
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
                    ? 'h-12 w-12 rounded-full bg-[#FFF7F0] text-[#F47721] border border-[#F47721]/30 shadow-md shadow-[#F47721]/15 font-bold'
                    : 'h-10 w-10 rounded-full text-[#666666] hover:text-[#252525] hover:bg-[#FAFAFA]'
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
              className="flex h-10 w-10 items-center justify-center rounded-full text-[#666666] hover:text-[#D94A43] hover:bg-red-50 transition-all duration-200 active:scale-95"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </aside>

      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/90 backdrop-blur-xl border-t border-[#EEEEEE]/90 px-2 py-1.5 shadow-[0_-8px_30px_rgba(0,0,0,0.06)] safe-area-bottom print:hidden">
        <div className="w-full overflow-x-auto no-scrollbar">
          <div className="flex w-max min-w-full items-center justify-around gap-1 mx-auto px-1">
            {visibleLinks.map((link) => {
              const Icon = link.icon;
              const isActive = isLinkActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`flex flex-col items-center justify-center min-w-[58px] py-1 px-1.5 rounded-2xl transition-all duration-200 ease-out active:scale-95 ${isActive
                    ? 'text-[#F47721]'
                    : 'text-[#666666] hover:text-[#252525]'
                    }`}
                >
                  <div
                    className={`flex items-center justify-center h-8 w-10 rounded-full transition-all duration-200 ${isActive ? 'bg-[#FFF7F0] text-[#F47721] border border-[#F47721]/25 shadow-2xs' : ''
                      }`}
                  >
                    <Icon className={`h-4.5 w-4.5 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
                  </div>
                  <span
                    className={`text-[9px] font-medium tracking-tight mt-0.5 truncate max-w-[64px] transition-colors ${isActive ? 'font-bold text-[#F47721]' : ''
                      }`}
                  >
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
                className="flex flex-col items-center justify-center min-w-[58px] py-1 px-1.5 rounded-2xl text-[#666666] hover:text-[#D94A43] transition-all duration-200 active:scale-95"
              >
                <div className="flex items-center justify-center h-8 w-10 rounded-full">
                  <LogOut className="h-4.5 w-4.5 stroke-2" />
                </div>
                <span className="text-[9px] font-medium tracking-tight mt-0.5 truncate max-w-[64px]">
                  Sign Out
                </span>
              </button>
            )}
          </div>
        </div>
      </nav>
    </>
  );
}
