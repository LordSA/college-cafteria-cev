'use client';

import Link from 'next/link';
import { LogOut, LogIn } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';

export function Header() {
  const { adminUser, adminProfile, loading, signOut, role } = useAdminAuth();

  const renderRoleBadge = () => {
    switch (role) {
      case 'developer':
        return (
          <span className="rounded-full bg-purple-50 border border-purple-200 px-2 py-0.5 text-[10px] font-bold text-purple-700">
            DEVELOPER
          </span>
        );
      case 'admin':
        return (
          <span className="rounded-full bg-[#fff1ea] border border-[#FF5200]/25 px-2.5 py-0.5 text-[10px] font-bold text-[#FF5200]">
            ADMIN
          </span>
        );
      case 'recharge':
        return (
          <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
            RECHARGE
          </span>
        );
      case 'staff':
        return (
          <span className="rounded-full bg-green-50 border border-green-200 px-2 py-0.5 text-[10px] font-bold text-[#269B62]">
            STAFF
          </span>
        );
      case 'printer':
        return (
          <span className="rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-bold text-blue-700">
            PRINTER
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/95 text-stone-900 backdrop-blur-md select-none px-4 py-3 sm:px-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2">
            <img src="/logo/logo_clr.svg" alt="" className="h-6 w-6 object-contain" />
            <span className="font-display text-sm font-extrabold tracking-tight text-stone-900 hover:text-[#FF5200] transition">
              Cafeteria CEV
            </span>
          </Link>
          {renderRoleBadge()}
        </div>

        <div className="flex items-center gap-3">
          {!loading && !adminUser && (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-1.5 text-xs font-bold text-white shadow-sm transition active:scale-95"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </Link>
          )}

          {!loading && adminUser && (
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-2 rounded-full bg-[#fafaf9] border border-stone-200/80 p-1 pr-3">
                <div className="h-6 w-6 rounded-full bg-[#fff1ea] text-[#FF5200] flex items-center justify-center text-[11px] font-extrabold border border-[#FF5200]/20">
                  {(adminProfile?.display_name || adminUser.email || 'A').slice(0, 1).toUpperCase()}
                </div>
                <span className="text-xs font-bold text-stone-900 hidden sm:inline max-w-[120px] truncate">
                  {adminProfile?.display_name || adminUser.email?.split('@')[0]}
                </span>
              </div>

              <button
                onClick={signOut}
                title="Sign Out"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#fafaf9] border border-stone-200/80 text-stone-600 hover:text-[#D94A43] hover:bg-red-50 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
