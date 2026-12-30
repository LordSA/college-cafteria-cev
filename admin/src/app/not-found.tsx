'use client';

import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#fafaf9] px-4 text-[#1c1917]">
      <div className="max-w-md w-full text-center bg-white p-8 rounded-3xl border border-[#e7e5e4] shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#fff1ea] border border-[#FF5200]/30 text-[#FF5200] shadow-xs">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-black text-[#1c1917]">404 — Not Found</h1>
        <p className="mt-1 text-xs text-[#57534e]">The administration route requested does not exist or has been relocated.</p>
        <div className="mt-6">
          <Link
            href="/"
            className="min-h-[44px] inline-flex items-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-[#FF5200]/20 transition active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Return to Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
