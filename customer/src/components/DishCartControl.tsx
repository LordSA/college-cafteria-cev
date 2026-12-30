'use client';

import type { MouseEvent } from 'react';
import { Plus, Minus } from 'lucide-react';

interface DishCartControlProps {
  quantity: number;
  isAvailable: boolean;
  isOutOfStock: boolean;
  cannotIncrement: boolean;
  onAdd: () => void;
  onDecrement: () => void;
  onIncrement: () => void;
  variant?: 'default' | 'overlay';
  soldOutLabel?: string;
}

export function DishCartControl({
  quantity,
  isAvailable,
  isOutOfStock,
  cannotIncrement,
  onAdd,
  onDecrement,
  onIncrement,
  variant = 'default',
  soldOutLabel = 'Stock Out',
}: DishCartControlProps) {
  const stop = (e: MouseEvent) => {
    e.stopPropagation();
  };

  if (!isAvailable || isOutOfStock) {
    if (quantity > 0) {
      return (
        <div
          onClick={stop}
          className={`flex items-center gap-2 rounded-full px-1.5 py-1 shadow-xs transition-all duration-200 ${
            variant === 'overlay'
              ? 'border border-white/25 bg-white/10 backdrop-blur-md'
              : 'border border-orange-200 dark:border-orange-500/30 bg-[#fff1ea] dark:bg-orange-950/40'
          }`}
        >
          <button
            type="button"
            onClick={onDecrement}
            aria-label="Decrease quantity"
            className={`flex h-8 w-8 items-center justify-center rounded-full touch-manipulation active:scale-90 transition-all duration-200 shadow-xs ${
              variant === 'overlay'
                ? 'bg-white/20 text-white hover:bg-white/30'
                : 'bg-white dark:bg-[#202230] text-stone-700 dark:text-white hover:bg-stone-100 dark:hover:bg-white/10'
            }`}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span
            className={`min-w-[20px] text-center text-xs font-extrabold tabular-nums ${
              variant === 'overlay' ? 'text-white' : 'text-orange-950 dark:text-orange-200'
            }`}
          >
            {quantity}
          </span>
          <button
            type="button"
            disabled
            aria-label="Max stock reached"
            className={`flex h-8 w-8 items-center justify-center rounded-full cursor-not-allowed transition-all duration-200 ${
              variant === 'overlay'
                ? 'bg-white/15 border border-white/25 text-white/75'
                : 'bg-stone-200 dark:bg-stone-800 text-stone-500 dark:text-stone-400 opacity-70'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    }

    return variant === 'overlay' ? (
      <span className="rounded-full bg-white/10 backdrop-blur-md border border-white/25 px-3.5 py-2 text-xs font-semibold text-white">
        {soldOutLabel}
      </span>
    ) : (
      <span className="inline-flex items-center rounded-full border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-[11px] font-bold text-rose-600 dark:text-rose-400">
        {soldOutLabel}
      </span>
    );
  }

  if (quantity > 0) {
    return (
      <div
        onClick={stop}
        className={`flex items-center gap-2 rounded-full px-1.5 py-1 shadow-xs transition-all duration-200 ${
          variant === 'overlay'
            ? 'border border-white/25 bg-white/10 backdrop-blur-md'
            : 'border border-orange-200 dark:border-orange-500/30 bg-[#fff1ea] dark:bg-orange-950/40'
        }`}
      >
        <button
          type="button"
          onClick={onDecrement}
          aria-label="Decrease quantity"
          className={`flex h-8 w-8 items-center justify-center rounded-full active:scale-90 transition-all duration-200 shadow-xs ${
            variant === 'overlay'
              ? 'bg-white/20 text-white hover:bg-white/30'
              : 'bg-white dark:bg-[#202230] text-stone-700 dark:text-white hover:bg-stone-100 dark:hover:bg-white/10'
          }`}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span
          className={`min-w-[20px] text-center text-xs font-extrabold tabular-nums ${
            variant === 'overlay' ? 'text-white' : 'text-orange-950 dark:text-orange-200'
          }`}
        >
          {quantity}
        </span>
        <button
          type="button"
          disabled={cannotIncrement}
          onClick={() => {
            if (!cannotIncrement) {
              onIncrement();
            }
          }}
          aria-label={cannotIncrement ? 'Max stock reached' : 'Increase quantity'}
          title={cannotIncrement ? 'Max stock reached' : 'Increase'}
          className={`flex h-8 w-8 items-center justify-center rounded-full touch-manipulation active:scale-90 transition-all duration-200 ${
            cannotIncrement
              ? variant === 'overlay'
                ? 'bg-white/15 border border-white/25 text-white/75 cursor-not-allowed'
                : 'bg-stone-200 dark:bg-stone-800 text-stone-500 dark:text-stone-400 cursor-not-allowed opacity-70'
              : 'bg-[#FF5200] text-white shadow-xs hover:bg-[#E04800]'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onAdd();
      }}
      aria-label="Add to cart"
      className="flex h-10 w-10 sm:h-11 sm:w-11 flex-shrink-0 items-center justify-center rounded-full bg-[#FF5200] hover:bg-[#E04800] text-white shadow-md shadow-[#FF5200]/20 transition touch-manipulation active:scale-90"
    >
      <Plus className="h-5 w-5 stroke-[2.5]" />
    </button>
  );
}
