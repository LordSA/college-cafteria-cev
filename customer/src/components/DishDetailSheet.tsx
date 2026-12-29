'use client';

import { X, UtensilsCrossed, Plus, Minus } from 'lucide-react';

export interface DishSheetItem {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  category_name?: string;
  is_available: boolean;
  track_inventory?: boolean;
  stock_quantity?: number;
  other_locked_quantity?: number;
}

interface DishDetailSheetProps {
  item: DishSheetItem | null;
  inCartQty: number;
  onClose: () => void;
  onAdd: (item: DishSheetItem) => void;
  onUpdateQty: (id: string, qty: number) => void;
}

export function DishDetailSheet({
  item,
  inCartQty,
  onClose,
  onAdd,
  onUpdateQty,
}: DishDetailSheetProps) {
  if (!item) return null;

  const isTracked = item.track_inventory !== false && Boolean(item.track_inventory);
  const maxStock = isTracked
    ? Math.max(0, (item.stock_quantity ?? 0) - (item.other_locked_quantity ?? 0))
    : 999;
  const balanceStock = Math.max(0, maxStock - inCartQty);
  const isOutOfStock = !item.is_available || (isTracked && maxStock <= 0);
  const cannotIncrement = !item.is_available || isOutOfStock || (isTracked && inCartQty >= maxStock);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-[2rem] sm:rounded-3xl bg-white dark:bg-[#161822] border-t sm:border border-stone-200/80 dark:border-white/10 shadow-2xl overflow-hidden pb-safe animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        <div className="relative h-56 w-full bg-stone-100 dark:bg-white/5 flex items-center justify-center">
          {item.image_url ? (
            <img
              src={item.image_url}
              alt={item.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <UtensilsCrossed className="h-14 w-14 text-stone-300 dark:text-stone-600" />
          )}
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dish preview"
            className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-black/70 transition active:scale-90"
          >
            <X className="h-4 w-4" />
          </button>
          {item.category_name && (
            <span className="absolute bottom-3 left-4 rounded-full bg-black/55 backdrop-blur-md border border-white/20 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
              {item.category_name}
            </span>
          )}
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-xl font-black tracking-tight text-stone-900 dark:text-white">
                {item.name}
              </h3>
              <p className="mt-1 font-mono text-lg font-black text-[#ff5e3a] tabular-nums">
                ₹{(item.price / 100).toFixed(0)}
              </p>
            </div>
            {isTracked && item.stock_quantity !== undefined && (
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold tabular-nums ${
                  balanceStock <= 5
                    ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'border-stone-200 dark:border-white/10 bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200'
                }`}
              >
                {isOutOfStock ? 'Sold Out' : `${balanceStock} left`}
              </span>
            )}
          </div>

          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
            {item.description || 'Prepared fresh daily at Cafeteria CEV kitchen counter.'}
          </p>

          <div className="pt-2">
            {inCartQty > 0 ? (
              <div className="flex items-center justify-between rounded-full border border-orange-200 dark:border-orange-500/30 bg-[#fff1ea] dark:bg-orange-950/40 p-2">
                <span className="pl-4 text-xs font-bold text-stone-700 dark:text-stone-200">
                  In your cart
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onUpdateQty(item.id, inCartQty - 1)}
                    aria-label="Decrease quantity"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-[#202230] text-stone-800 dark:text-white shadow-xs active:scale-90 transition"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-[24px] text-center font-mono text-sm font-black text-orange-950 dark:text-orange-100 tabular-nums">
                    {inCartQty}
                  </span>
                  <button
                    type="button"
                    disabled={cannotIncrement}
                    onClick={() => {
                      if (!cannotIncrement) {
                        onUpdateQty(item.id, inCartQty + 1);
                      }
                    }}
                    aria-label="Increase quantity"
                    className={`flex h-10 w-10 items-center justify-center rounded-full shadow-xs active:scale-90 transition ${
                      cannotIncrement
                        ? 'bg-stone-200 dark:bg-stone-800 text-stone-400 cursor-not-allowed opacity-60'
                        : 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white'
                    }`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : isOutOfStock ? (
              <div className="w-full rounded-full bg-stone-100 dark:bg-white/10 py-3.5 text-center text-xs font-bold text-stone-500 dark:text-stone-400">
                Currently Unavailable
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onAdd(item)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] py-4 text-sm font-black text-white shadow-lg shadow-orange-500/25 hover:opacity-95 active:scale-95 transition"
              >
                <Plus className="h-5 w-5" />
                <span>Add to Cart &bull; ₹{(item.price / 100).toFixed(0)}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
