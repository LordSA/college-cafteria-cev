'use client';

import { useState } from 'react';
import { Clock, RefreshCw } from 'lucide-react';
import { useStoreStatus } from '../context/StoreStatusContext';
import { RainyMascotIllustration } from './RainyMascotIllustration';

export function CanteenClosedView() {
  const { refreshStatus } = useStoreStatus();
  const [checking, setChecking] = useState(false);

  const handleManualCheck = async () => {
    setChecking(true);
    await refreshStatus();
    setTimeout(() => setChecking(false), 600);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#fafaf9] dark:bg-[#0d0e12] text-stone-900 dark:text-stone-100 px-5 sm:px-8 pb-8 sm:pb-12 pt-[calc(2rem+var(--tauri-safe-top,0px))] select-none transition-colors duration-200">
      <main className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 items-center gap-8 lg:gap-10">
        <div className="lg:col-span-6 space-y-5 order-2 lg:order-1">
          <div className="flex items-center justify-center lg:justify-start gap-2.5">
            <img src="/logo/logo_clr.svg" alt="Cafeteria CEV" className="h-9 w-9 object-contain" />
            <span className="text-xs pt-3 font-black tracking-wider uppercase text-stone-800 dark:text-stone-200">
              Cafeteria CEV
            </span>
          </div>

          <div className="space-y-2 text-center lg:text-left">
            <h1 className="font-serif text-4xl sm:text-6xl font-black tracking-tight text-stone-900 dark:text-white leading-none">
              We Are Closed
            </h1>
            <p className="text-sm sm:text-base font-medium text-[#ff5e3a] dark:text-orange-400">
              Sorry, our kitchen counter isn&apos;t accepting orders right now...
            </p>
          </div>

          <div className="max-w-md mx-auto lg:mx-0 space-y-5">
            <div className="rounded-2xl bg-white dark:bg-[#161822] border border-[#ff5e3a]/25 dark:border-white/15 p-4 sm:p-5 text-left space-y-2.5 shadow-xs">
              <div className="flex items-center gap-2 text-stone-900 dark:text-stone-100 text-xs font-bold">
                <Clock className="h-4 w-4 text-[#ff5e3a] shrink-0" />
                <span>Operating Hours</span>
              </div>
              <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 pl-6 space-y-1">
                <div className="flex justify-between gap-3">
                  <span>Monday – Friday:</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">9:00 AM – 4:00 PM</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>Break Time (Closed):</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">2:00 PM - 2:30 PM</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>Saturday (Special Class):</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">9:00 AM - 4:00 PM</span>
                </div>
              </div>
            </div>

            <div className="flex justify-center lg:justify-start">
              <button
                type="button"
                onClick={handleManualCheck}
                disabled={checking}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] hover:opacity-95 px-8 py-3 text-xs font-black text-white shadow-lg shadow-orange-500/25 active:scale-95 disabled:opacity-60 transition-all cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                <span>{checking ? 'Checking Status...' : 'Check If Open'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 flex items-center justify-center order-1 lg:order-2">
          <div className="relative w-full max-w-[230px] sm:max-w-[290px] lg:max-w-[340px] flex items-center justify-center">
            <RainyMascotIllustration mood="sad" />
          </div>
        </div>
      </main>
    </div>
  );
}
