'use client';

import { useState, useMemo } from 'react';
import { Printer, X, Loader2, Calendar, AlertCircle } from 'lucide-react';
import { fetchAndPrintSalesSheet } from '../lib/thermalReceipt';

type PrintRangeChoice = 'today' | 'yesterday' | 'selected_date' | 'selected_timeframe';

interface PrintSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiBaseUrl?: string;
  accessToken?: string;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstYmd(offsetDays = 0): string {
  const ist = new Date(Date.now() + IST_OFFSET_MS + offsetDays * 24 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function PrintSheetModal({
  isOpen,
  onClose,
  apiBaseUrl,
  accessToken,
}: PrintSheetModalProps) {
  const todayIst = useMemo(() => getIstYmd(0), []);
  const yesterdayIst = useMemo(() => getIstYmd(-1), []);

  const [choice, setChoice] = useState<PrintRangeChoice>('today');
  const [selectedDate, setSelectedDate] = useState<string>(todayIst);
  const [startDate, setStartDate] = useState<string>(() => getIstYmd(-6));
  const [endDate, setEndDate] = useState<string>(todayIst);
  const [printing, setPrinting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleConfirmPrint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiBaseUrl || !accessToken) return;

    if (choice === 'selected_date' && !selectedDate) {
      setErrorMsg('Please select a date.');
      return;
    }
    if (choice === 'selected_timeframe' && (!startDate || !endDate || startDate > endDate)) {
      setErrorMsg('Please choose a valid start and end date.');
      return;
    }

    setPrinting(true);
    setErrorMsg(null);
    try {
      if (choice === 'today') {
        await fetchAndPrintSalesSheet(apiBaseUrl, accessToken, { mode: 'day', date: todayIst });
      } else if (choice === 'yesterday') {
        await fetchAndPrintSalesSheet(apiBaseUrl, accessToken, { mode: 'day', date: yesterdayIst });
      } else if (choice === 'selected_date') {
        await fetchAndPrintSalesSheet(apiBaseUrl, accessToken, { mode: 'day', date: selectedDate });
      } else {
        await fetchAndPrintSalesSheet(apiBaseUrl, accessToken, {
          mode: 'range',
          startDate,
          endDate,
        });
      }
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to print 80mm sales sheet');
    } finally {
      setPrinting(false);
    }
  };

  const options: Array<{ key: PrintRangeChoice; label: string; sub: string }> = [
    { key: 'today', label: 'Today', sub: todayIst },
    { key: 'yesterday', label: 'Yesterday', sub: yesterdayIst },
    { key: 'selected_date', label: 'Selected Date', sub: 'Pick any calendar date' },
    { key: 'selected_timeframe', label: 'Selected Timeframe', sub: 'Custom date range' },
  ];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 admin-backdrop-enter">
      <form
        onSubmit={handleConfirmPrint}
        className="w-full max-w-md rounded-3xl border border-[#EEEEEE] bg-white p-6 shadow-2xl space-y-5 admin-modal-enter"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EEEEEE] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF7F0] text-[#F47721] border border-[#F47721]/20">
              <Printer className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#252525]">Print Sales Sheet (80mm)</h2>
              <p className="text-[11px] text-[#666666]">Choose the day or timeframe to print</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !printing && onClose()}
            className="rounded-lg p-1.5 text-[#888888] hover:bg-[#FAFAFA] hover:text-[#252525] transition"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {options.map((opt) => {
            const active = choice === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setChoice(opt.key);
                  setErrorMsg(null);
                }}
                className={`rounded-2xl border p-3 text-left transition ${
                  active
                    ? 'border-[#F47721] bg-[#FFF7F0] ring-1 ring-[#F47721]'
                    : 'border-[#EEEEEE] bg-white hover:bg-[#FAFAFA]'
                }`}
              >
                <div className={`text-xs font-bold ${active ? 'text-[#F47721]' : 'text-[#252525]'}`}>
                  {opt.label}
                </div>
                <div className="mt-0.5 text-[10px] font-mono text-[#888888] truncate">
                  {opt.sub}
                </div>
              </button>
            );
          })}
        </div>

        {choice === 'selected_date' && (
          <div className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5 space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-[#252525]">
              <Calendar className="h-3.5 w-3.5 text-[#F47721]" />
              <span>Select Date</span>
            </label>
            <input
              type="date"
              value={selectedDate}
              max={todayIst}
              onChange={(e) => setSelectedDate(e.target.value)}
              required
              className="w-full rounded-xl border border-[#EEEEEE] bg-white px-3 py-2 text-xs font-semibold text-[#252525] focus:border-[#F47721] focus:outline-none focus:ring-2 focus:ring-[#F47721]/20"
            />
          </div>
        )}

        {choice === 'selected_timeframe' && (
          <div className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5 grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#252525] mb-1">From Date</label>
              <input
                type="date"
                value={startDate}
                max={todayIst}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full rounded-xl border border-[#EEEEEE] bg-white px-3 py-2 text-xs font-semibold text-[#252525] focus:border-[#F47721] focus:outline-none focus:ring-2 focus:ring-[#F47721]/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#252525] mb-1">To Date</label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                max={todayIst}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className="w-full rounded-xl border border-[#EEEEEE] bg-white px-3 py-2 text-xs font-semibold text-[#252525] focus:border-[#F47721] focus:outline-none focus:ring-2 focus:ring-[#F47721]/20"
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-[#D94A43] flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EEEEEE]">
          <button
            type="button"
            onClick={onClose}
            disabled={printing}
            className="rounded-full border border-[#EEEEEE] bg-white px-4 py-2 text-xs font-bold text-[#666666] hover:bg-[#FAFAFA] transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={printing}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F47721] hover:bg-[#E06310] px-5 py-2 text-xs font-black text-white shadow-md shadow-[#F47721]/20 disabled:opacity-60 transition active:scale-95"
          >
            {printing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
            <span>{printing ? 'Printing...' : 'Print Sheet'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
