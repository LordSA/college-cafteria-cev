'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MoonStar, Clock, RefreshCw, HelpCircle, UtensilsCrossed } from 'lucide-react';
import { useStoreStatus } from '../context/StoreStatusContext';

export function CanteenClosedView() {
  const { closedMessage, refreshStatus } = useStoreStatus();
  const [checking, setChecking] = useState(false);

  const handleManualCheck = async () => {
    setChecking(true);
    await refreshStatus();
    setTimeout(() => setChecking(false), 600);
  };

  return (
    <div className="min-h-screen bg-[#fafaf9] dark:bg-[#0d0e12] text-stone-900 dark:text-stone-100 flex flex-col justify-between p-4 sm:p-6 select-none transition-colors duration-200">

      <main className="max-w-md w-full mx-auto my-auto py-8">
        <div className="relative rounded-3xl bg-white dark:bg-[#161820] border border-black/[0.06] dark:border-white/10 p-7 sm:p-8 shadow-xl dark:shadow-2xl text-center overflow-hidden">
          <div className="absolute -top-24 -left-24 h-48 w-48 rounded-full bg-[#ff5e3a]/10 dark:bg-[#ff5e3a]/15 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -right-24 h-48 w-48 rounded-full bg-[#ffa040]/10 dark:bg-[#ffa040]/15 blur-3xl pointer-events-none" />

          <div className="relative mx-auto mb-5 h-20 w-full">
            <div className="relative">
              <img src="/logo/logo_clr.svg" alt="icon" className="h-16 print:h-10 w-full object-contain" />
              <h1 className="text-xl py-1 print:text-sm font-extrabold tracking-tight text-[#252525] uppercase">
                Cafeteria CEV
              </h1>
            </div>
          </div>
          <h2 className="text-2xl font-black text-stone-900 dark:text-white tracking-tight mb-2">
            We Are Closed
          </h2>
          <div className="rounded-2xl bg-stone-50 dark:bg-white/[0.04] border border-stone-200/70 dark:border-white/[0.06] p-4 text-left space-y-2 mb-6">
            <div className="flex items-center gap-2 text-stone-900 dark:text-stone-100 text-xs font-bold">
              <Clock className="h-4 w-4 text-[#ff5e3a] shrink-0" />
              <span>Operating Hours</span>
            </div>
            <div className="text-[11px] text-stone-500 dark:text-stone-400 pl-6 space-y-0.5">
              <div className="flex justify-between">
                <span>Monday – Friday:</span>
                <span className="font-semibold text-stone-700 dark:text-stone-200">9:00 AM – 4:00 PM</span>
              </div>
              <div className="flex justify-between">
                <span>Break Time(Closed): </span>
                <span className="font-semibold text-stone-700 dark:text-stone-200">2:00 PM - 2:30 PM</span>
              </div>
              <div className="flex justify-between">
                <span>Saturday(Special Class)</span>
                <span className="font-semibold text-stone-700 dark:text-stone-200">9:00 AM - 4:00 PM</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleManualCheck}
            disabled={checking}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff5e3a] to-[#ffa040] hover:from-[#ff4b4b] hover:to-[#ff7844] py-3 px-5 text-xs font-black text-white shadow-lg shadow-[#ff5e3a]/25 active:scale-95 disabled:opacity-60 transition-all cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking Status...' : 'Check If Open'}</span>
          </button>
        </div>
      </main>
    </div>
  );
}
