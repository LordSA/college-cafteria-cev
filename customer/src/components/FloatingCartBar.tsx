'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

interface FloatingCartBarProps {
  itemCount: number;
  subtotal: number;
  remainingSeconds: number;
  isTimerPaused?: boolean;
  href?: string;
  ctaLabel?: string;
}

function formatTimer(totalSeconds: number) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function FloatingCartBar({
  itemCount,
  subtotal,
  remainingSeconds,
  isTimerPaused = false,
  href = '/cart',
  ctaLabel = 'View Cart',
}: FloatingCartBarProps) {
  if (itemCount <= 0) return null;

  return (
    <div className="fixed floating-cart-bottom left-3 right-3 z-40 max-w-md md:max-w-xl mx-auto rounded-full border border-stone-200/90 dark:border-white/15 bg-white/95 dark:bg-[#161822]/95 p-2 pl-5 shadow-2xl backdrop-blur-md transition-all duration-200 ease-out animate-in fade-in slide-in-from-bottom-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 truncate tabular-nums">
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
            {remainingSeconds > 0
              ? ` · ${isTimerPaused ? 'Paused' : formatTimer(remainingSeconds)}`
              : ''}
          </p>
          <p className="font-display text-lg font-extrabold text-stone-900 dark:text-white tabular-nums leading-tight">
            ₹{(subtotal / 100).toFixed(0)}
          </p>
        </div>

        <Link
          href={href}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-orange-500/25 hover:opacity-95 transition-all duration-200 active:scale-95 flex-shrink-0"
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
