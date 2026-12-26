'use client';

import { useEffect, useMemo, useState } from 'react';
import { TrendingUp, Loader2 } from 'lucide-react';

interface MonthlySpendingBucket {
  monthKey: string;
  label: string;
  shortLabel: string;
  totalPaise: number;
  onlinePaise: number;
  walletPaise?: number;
  payLaterPaise: number;
  orderCount: number;
}

interface MonthlySpendingResponse {
  months_count: number;
  total_range_paise: number;
  current_month_paise: number;
  previous_month_paise: number;
  months: MonthlySpendingBucket[];
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

export function MonthlySpendingChart({ accessToken }: { accessToken?: string | null }) {
  const [monthsRange, setMonthsRange] = useState<6 | 12>(6);
  const [data, setData] = useState<MonthlySpendingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    async function loadMonthlySpending() {
      if (!accessToken || !API_BASE_URL) {
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/v1/orders/me/monthly-spending?months=${monthsRange}&t=${Date.now()}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: 'no-store',
          }
        );
        if (res.ok) {
          const json = await res.json();
          if (active && json.success && json.data) {
            setData(json.data);
            const buckets: MonthlySpendingBucket[] = Array.isArray(json.data.months)
              ? json.data.months
              : [];
            setSelectedIdx(buckets.length > 0 ? buckets.length - 1 : null);
          }
        }
      } catch {
      } finally {
        if (active) setLoading(false);
      }
    }

    loadMonthlySpending();
    return () => {
      active = false;
    };
  }, [accessToken, monthsRange]);

  const months = useMemo(() => data?.months || [], [data]);
  const maxPaise = useMemo(() => {
    const peak = Math.max(0, ...months.map((m) => m.totalPaise));
    return peak > 0 ? peak : 10000;
  }, [months]);

  const activeBucket =
    selectedIdx !== null && months[selectedIdx]
      ? months[selectedIdx]
      : months[months.length - 1] || null;

  return (
    <div className="rounded-3xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#161822] p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-stone-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#ff5e3a]" />
            <span>Monthly Spending</span>
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Track your canteen payments across current &amp; previous months
          </p>
        </div>

        <div className="inline-flex rounded-full border border-stone-200 dark:border-white/10 bg-stone-100 dark:bg-white/5 p-1 text-xs font-bold">
          {([6, 12] as const).map((rangeOption) => (
            <button
              key={rangeOption}
              type="button"
              onClick={() => setMonthsRange(rangeOption)}
              className={`rounded-full px-3 py-1 transition ${
                monthsRange === rangeOption
                  ? 'bg-[#ff5e3a] text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              {rangeOption}M
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-stone-400 gap-2 text-xs font-semibold">
          <Loader2 className="h-4 w-4 animate-spin text-[#ff5e3a]" />
          <span>Loading spending history...</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-2xl bg-orange-50/70 dark:bg-orange-500/10 border border-orange-200/80 dark:border-orange-500/20 p-3.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#ff5e3a] block">
                This Month
              </span>
              <span className="mt-1 block font-mono text-lg font-black text-stone-900 dark:text-white tabular-nums">
                ₹{((data?.current_month_paise || 0) / 100).toFixed(2)}
              </span>
            </div>

            <div className="rounded-2xl bg-stone-50 dark:bg-white/5 border border-stone-200/80 dark:border-white/10 p-3.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 block">
                Last Month
              </span>
              <span className="mt-1 block font-mono text-lg font-black text-stone-900 dark:text-white tabular-nums">
                ₹{((data?.previous_month_paise || 0) / 100).toFixed(2)}
              </span>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-2xl bg-stone-50 dark:bg-white/5 border border-stone-200/80 dark:border-white/10 p-3.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 block">
                {monthsRange}-Month Total
              </span>
              <span className="mt-1 block font-mono text-lg font-black text-stone-900 dark:text-white tabular-nums">
                ₹{((data?.total_range_paise || 0) / 100).toFixed(2)}
              </span>
            </div>
          </div>

          <div className="pt-2">
            <div className="flex items-end justify-between gap-1.5 sm:gap-2.5 h-44 px-1 border-b border-stone-200 dark:border-white/10 pb-2">
              {months.map((m, idx) => {
                const pct = m.totalPaise > 0 ? Math.max(8, Math.round((m.totalPaise / maxPaise) * 100)) : 4;
                const isSelected = activeBucket?.monthKey === m.monthKey;
                return (
                  <button
                    key={m.monthKey}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className="group flex-1 h-full flex flex-col justify-end items-center gap-1.5 focus:outline-none"
                    title={`${m.label}: ₹${(m.totalPaise / 100).toFixed(2)} (${m.orderCount} orders)`}
                  >
                    <span
                      className={`text-[9px] font-mono font-bold tabular-nums transition-opacity ${
                        isSelected
                          ? 'text-[#ff5e3a] opacity-100'
                          : 'text-stone-400 opacity-0 group-hover:opacity-100 hidden sm:block'
                      }`}
                    >
                      {m.totalPaise > 0 ? `₹${Math.round(m.totalPaise / 100)}` : ''}
                    </span>
                    <div className="w-full max-w-[34px] flex-1 flex items-end justify-center">
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t-xl transition-all duration-300 ${
                          m.totalPaise === 0
                            ? 'bg-stone-200/70 dark:bg-white/10'
                            : isSelected
                              ? 'bg-gradient-to-t from-[#ff4b4b] to-[#ffa040] shadow-md shadow-orange-500/25'
                              : 'bg-orange-200 dark:bg-orange-500/35 group-hover:bg-[#ff7043]'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-1.5 sm:gap-2.5 px-1 pt-2">
              {months.map((m, idx) => {
                const isSelected = activeBucket?.monthKey === m.monthKey;
                return (
                  <button
                    key={m.monthKey}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className={`flex-1 text-center text-[10px] font-bold transition ${
                      isSelected
                        ? 'text-[#ff5e3a]'
                        : 'text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {activeBucket && (
            <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-stone-50/80 dark:bg-white/[0.03] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-stone-900 dark:text-white">{activeBucket.label}</span>
                <span className="ml-2 text-[11px] text-stone-500 dark:text-stone-400">
                  {activeBucket.orderCount} order{activeBucket.orderCount === 1 ? '' : 's'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span className="text-stone-600 dark:text-stone-300">
                  Online: <strong className="text-stone-900 dark:text-white">₹{(activeBucket.onlinePaise / 100).toFixed(2)}</strong>
                </span>
                {(activeBucket.walletPaise || 0) > 0 && (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Wallet: <strong>₹{((activeBucket.walletPaise || 0) / 100).toFixed(2)}</strong>
                  </span>
                )}
                {activeBucket.payLaterPaise > 0 && (
                  <span className="text-indigo-600 dark:text-indigo-300">
                    Pay Later: <strong>₹{(activeBucket.payLaterPaise / 100).toFixed(2)}</strong>
                  </span>
                )}
                <span className="font-black text-[#ff5e3a]">
                  Total: ₹{(activeBucket.totalPaise / 100).toFixed(2)}
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
