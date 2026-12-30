'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Printer,
  Calendar,
  Clock,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Settings,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  loadPrinterSettings,
  type PrinterSettingsConfig,
  type PrintDispatchMode,
} from '../lib/printerSettings';
import {
  printTodaySalesSheet,
  renderTodaySalesSheetPng,
  type TodaySalesSheetRow,
} from '../lib/thermalReceipt';

type DatasheetMode = 'day' | 'hour' | 'week' | 'month' | 'range' | 'dates';
type PrintModeChoice = 'saved' | PrintDispatchMode;

interface SalesSheetApiResponse {
  title?: string;
  mode: string;
  date_label: string;
  generated_at_label: string;
  orders_count: number;
  items: TodaySalesSheetRow[];
  total_income_paise: number;
  razorpay_food_paise?: number;
  wallet_spent_paise?: number;
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787').replace(/\/+$/, '');

function getIstTodayYmd(): string {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return istNow.toISOString().slice(0, 10);
}

function addDaysYmd(ymd: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
  return d.toISOString().slice(0, 10);
}

export function DeveloperPrintDatasheetTab({
  accessToken,
}: {
  accessToken?: string;
}) {
  const todayYmd = useMemo(() => getIstTodayYmd(), []);

  const [mode, setMode] = useState<DatasheetMode>('day');
  const [singleDate, setSingleDate] = useState<string>(todayYmd);
  const [hourDate, setHourDate] = useState<string>(todayYmd);
  const [startHour, setStartHour] = useState<number>(9);
  const [endHour, setEndHour] = useState<number>(16);
  const [weekStart, setWeekStart] = useState<string>(() => addDaysYmd(todayYmd, -6));
  const [weekEnd, setWeekEnd] = useState<string>(todayYmd);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayYmd.slice(0, 7));
  const [rangeStart, setRangeStart] = useState<string>(() => addDaysYmd(todayYmd, -6));
  const [rangeEnd, setRangeEnd] = useState<string>(todayYmd);

  const [calendarYear, setCalendarYear] = useState<number>(() => Number(todayYmd.slice(0, 4)));
  const [calendarMonth, setCalendarMonth] = useState<number>(() => Number(todayYmd.slice(5, 7)) - 1);
  const [selectedDates, setSelectedDates] = useState<string[]>([todayYmd]);

  const [printerSettings, setPrinterSettings] = useState<PrinterSettingsConfig>(() => loadPrinterSettings());
  const [printChoice, setPrintChoice] = useState<PrintModeChoice>('saved');

  const [sheetData, setSheetData] = useState<SalesSheetApiResponse | null>(null);
  const [previewPngUrl, setPreviewPngUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printNotice, setPrintNotice] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setPrinterSettings(loadPrinterSettings());
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const handleWeekStartChange = (nextStart: string) => {
    setWeekStart(nextStart);
    if (nextStart) {
      setWeekEnd(addDaysYmd(nextStart, 6));
    }
  };

  const toggleCalendarDate = (ymd: string) => {
    setSelectedDates((prev) => {
      if (prev.includes(ymd)) {
        return prev.filter((d) => d !== ymd);
      }
      return [...prev, ymd].sort();
    });
  };

  const fetchDatasheet = useCallback(async () => {
    if (!accessToken) return;

    if (mode === 'dates' && selectedDates.length === 0) {
      setSheetData(null);
      setError('Select at least one day from the calendar.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const url = new URL(`${API_BASE_URL}/api/v1/admin/reports/sales-sheet`);
      url.searchParams.set('mode', mode);
      url.searchParams.set('t', String(Date.now()));

      if (mode === 'day') {
        url.searchParams.set('date', singleDate);
      } else if (mode === 'hour') {
        url.searchParams.set('date', hourDate);
        url.searchParams.set('start_hour', String(startHour));
        url.searchParams.set('end_hour', String(Math.max(startHour, endHour)));
      } else if (mode === 'week') {
        url.searchParams.set('start_date', weekStart);
        url.searchParams.set('end_date', weekEnd);
      } else if (mode === 'month') {
        url.searchParams.set('month', selectedMonth);
      } else if (mode === 'range') {
        url.searchParams.set('start_date', rangeStart);
        url.searchParams.set('end_date', rangeEnd);
      } else if (mode === 'dates') {
        url.searchParams.set('dates', selectedDates.join(','));
      }

      const res = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Failed to load sales datasheet');
      }
      setSheetData(json.data);
    } catch (err: any) {
      setError(err?.message || 'Error fetching sales datasheet');
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    mode,
    singleDate,
    hourDate,
    startHour,
    endHour,
    weekStart,
    weekEnd,
    selectedMonth,
    rangeStart,
    rangeEnd,
    selectedDates,
  ]);

  useEffect(() => {
    fetchDatasheet();
  }, [fetchDatasheet]);

  useEffect(() => {
    let cancelled = false;
    if (!sheetData) {
      setPreviewPngUrl(null);
      return;
    }

    renderTodaySalesSheetPng(
      {
        title: sheetData.title || 'SALES DATASHEET',
        dateLabel: sheetData.date_label,
        generatedAtLabel: sheetData.generated_at_label,
        ordersCount: Number(sheetData.orders_count || 0),
        items: Array.isArray(sheetData.items) ? sheetData.items : [],
        totalIncomePaise: Number(sheetData.total_income_paise || 0),
        razorpayFoodPaise: Number(sheetData.razorpay_food_paise ?? 0),
        walletSpentPaise: Number(sheetData.wallet_spent_paise ?? 0),
      },
      printerSettings.printMarginMm
    ).then(({ dataUrl }) => {
      if (!cancelled) {
        setPreviewPngUrl(dataUrl);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [sheetData, printerSettings.printMarginMm]);

  const handlePrint = async () => {
    if (!sheetData) return;
    setPrinting(true);
    setError(null);
    setPrintNotice(null);

    try {
      const dispatchOverride = printChoice === 'saved' ? undefined : printChoice;
      const result = await printTodaySalesSheet(
        {
          title: sheetData.title || 'SALES DATASHEET',
          dateLabel: sheetData.date_label,
          generatedAtLabel: sheetData.generated_at_label,
          ordersCount: Number(sheetData.orders_count || 0),
          items: Array.isArray(sheetData.items) ? sheetData.items : [],
          totalIncomePaise: Number(sheetData.total_income_paise || 0),
          razorpayFoodPaise: Number(sheetData.razorpay_food_paise ?? 0),
          walletSpentPaise: Number(sheetData.wallet_spent_paise ?? 0),
        },
        dispatchOverride
      );
      setPrintNotice(
        result.method === 'direct'
          ? 'Sent directly to 80mm receipt printer (ESC/POS).'
          : 'Sent to 80mm system print spooler.'
      );
      setTimeout(() => setPrintNotice(null), 4000);
    } catch (err: any) {
      setError(err?.message || 'Failed to print datasheet');
    } finally {
      setPrinting(false);
    }
  };

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(Date.UTC(calendarYear, calendarMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(calendarYear, calendarMonth + 1, 0)).getUTCDate();
    const cells: Array<{ day: number; ymd: string } | null> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const mm = String(calendarMonth + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      cells.push({ day, ymd: `${calendarYear}-${mm}-${dd}` });
    }
    return cells;
  }, [calendarYear, calendarMonth]);

  const monthHeading = useMemo(() => {
    return new Date(Date.UTC(calendarYear, calendarMonth, 15)).toLocaleDateString('en-IN', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    });
  }, [calendarYear, calendarMonth]);

  const shiftCalendarMonth = (delta: number) => {
    const d = new Date(Date.UTC(calendarYear, calendarMonth + delta, 15));
    setCalendarYear(d.getUTCFullYear());
    setCalendarMonth(d.getUTCMonth());
  };

  const hourOptions = useMemo(() => {
    return Array.from({ length: 24 }, (_, h) => ({
      value: h,
      label: `${String(h).padStart(2, '0')}:00`,
      endLabel: `${String(h).padStart(2, '0')}:59`,
    }));
  }, []);

  const modeButtons: Array<{ key: DatasheetMode; label: string }> = [
    { key: 'day', label: 'Day Basis' },
    { key: 'hour', label: 'Hour Basis' },
    { key: 'week', label: 'Weekly Basis' },
    { key: 'month', label: 'Monthly Basis' },
    { key: 'range', label: 'Date Range' },
    { key: 'dates', label: 'Pick Days' },
  ];

  const savedDispatchLabel =
    printerSettings.printDispatchMode === 'direct_hardware'
      ? 'Direct USB/COM'
      : printerSettings.printDispatchMode === 'system_spooler'
        ? 'System Spooler'
        : 'Auto';

  return (
    <div className="grid gap-6 lg:grid-cols-12 items-start">
      <div className="lg:col-span-7 space-y-5">
        <div className="rounded-3xl bg-white border border-[#e7e5e4] p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7e5e4] pb-4">
            <div>
              <h2 className="text-base font-black text-[#1c1917] flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#FF5200]" />
                <span>Print Datasheet</span>
              </h2>
              <p className="text-xs text-[#57534e] mt-0.5">
                Filter sold items by day, hour window, week, month, date range, or specific calendar days and print to your 80mm receipt printer.
              </p>
            </div>

            <button
              type="button"
              onClick={fetchDatasheet}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-[#fafaf9] hover:bg-[#fff1ea] px-3.5 py-1.5 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] disabled:opacity-50 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#FF5200] ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#57534e]">
              Basis
            </span>
            <div className="flex flex-wrap gap-2">
              {modeButtons.map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setMode(b.key)}
                  className={`rounded-full px-3.5 py-2 text-xs font-bold transition ${
                    mode === b.key
                      ? 'bg-[#FF5200] text-white shadow-sm shadow-[#FF5200]/25'
                      : 'bg-[#fafaf9] border border-[#e7e5e4] text-[#555555] hover:bg-[#fff1ea] hover:text-[#FF5200]'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#e7e5e4] bg-[#fafaf9] p-4 space-y-3">
            {mode === 'day' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#1c1917]">Select Day</label>
                <input
                  type="date"
                  value={singleDate}
                  onChange={(e) => setSingleDate(e.target.value)}
                  className="w-full sm:w-64 rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                />
              </div>
            )}

            {mode === 'hour' && (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1c1917]">Date</label>
                  <input
                    type="date"
                    value={hourDate}
                    onChange={(e) => setHourDate(e.target.value)}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1c1917] flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#FF5200]" />
                    <span>From Hour</span>
                  </label>
                  <select
                    value={startHour}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setStartHour(val);
                      if (endHour < val) setEndHour(val);
                    }}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  >
                    {hourOptions.map((h) => (
                      <option key={h.value} value={h.value}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1c1917] flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#FF5200]" />
                    <span>To Hour</span>
                  </label>
                  <select
                    value={Math.max(startHour, endHour)}
                    onChange={(e) => setEndHour(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  >
                    {hourOptions
                      .filter((h) => h.value >= startHour)
                      .map((h) => (
                        <option key={h.value} value={h.value}>
                          {h.endLabel}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            )}

            {mode === 'week' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1c1917]">Week Start Day</label>
                  <input
                    type="date"
                    value={weekStart}
                    onChange={(e) => handleWeekStartChange(e.target.value)}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1c1917]">Week End Day</label>
                  <input
                    type="date"
                    value={weekEnd}
                    min={weekStart}
                    onChange={(e) => setWeekEnd(e.target.value)}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === 'month' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#1c1917]">Select Month</label>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full sm:w-64 rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                />
              </div>
            )}

            {mode === 'range' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1c1917]">From Date</label>
                  <input
                    type="date"
                    value={rangeStart}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRangeStart(val);
                      if (rangeEnd < val) setRangeEnd(val);
                    }}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#1c1917]">To Date</label>
                  <input
                    type="date"
                    value={rangeEnd}
                    min={rangeStart}
                    onChange={(e) => setRangeEnd(e.target.value)}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === 'dates' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => shiftCalendarMonth(-1)}
                    className="rounded-lg border border-[#e7e5e4] bg-white p-1.5 text-[#555555] hover:border-[#FF5200] hover:text-[#FF5200] transition"
                    aria-label="Previous month"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-xs font-black text-[#1c1917]">{monthHeading}</span>
                  <button
                    type="button"
                    onClick={() => shiftCalendarMonth(1)}
                    className="rounded-lg border border-[#e7e5e4] bg-white p-1.5 text-[#555555] hover:border-[#FF5200] hover:text-[#FF5200] transition"
                    aria-label="Next month"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#78716c]">
                  <span>Sun</span>
                  <span>Mon</span>
                  <span>Tue</span>
                  <span>Wed</span>
                  <span>Thu</span>
                  <span>Fri</span>
                  <span>Sat</span>
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {calendarCells.map((cell, idx) => {
                    if (!cell) {
                      return <div key={`empty-${idx}`} className="h-8" />;
                    }
                    const isSelected = selectedDates.includes(cell.ymd);
                    return (
                      <button
                        key={cell.ymd}
                        type="button"
                        onClick={() => toggleCalendarDate(cell.ymd)}
                        className={`h-8 rounded-lg text-xs font-bold transition ${
                          isSelected
                            ? 'bg-[#FF5200] text-white shadow-xs'
                            : 'bg-white border border-[#e7e5e4] text-[#1c1917] hover:border-[#FF5200] hover:text-[#FF5200]'
                        }`}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {selectedDates.map((d) => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1 rounded-full bg-[#fff1ea] border border-[#FF5200]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#FF5200]"
                    >
                      <span>{d}</span>
                      <button
                        type="button"
                        onClick={() => toggleCalendarDate(d)}
                        className="hover:text-[#D94A43]"
                        aria-label={`Remove ${d}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {selectedDates.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedDates([])}
                      className="text-[10px] font-bold text-[#57534e] hover:text-[#D94A43] ml-1"
                    >
                      Clear All
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#57534e]">
              Print Method (80mm Black &amp; White)
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: 'saved', label: `Saved (${savedDispatchLabel})` },
                  { key: 'direct_hardware', label: 'Direct Print (USB/COM)' },
                  { key: 'system_spooler', label: 'Spool Print (OS)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPrintChoice(opt.key)}
                  className={`rounded-full px-3 py-2 text-[11px] font-bold border transition text-center ${
                    printChoice === opt.key
                      ? 'border-[#FF5200] bg-[#fff1ea] text-[#FF5200]'
                      : 'border-[#e7e5e4] bg-white text-[#555555] hover:bg-[#fafaf9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-[#e7e5e4] bg-[#fafaf9] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#57534e]">
              <span>
                Applied: <strong className="text-[#1c1917]">{printerSettings.paperWidthMm}mm</strong> &middot;{' '}
                <strong className="text-[#1c1917]">
                  {printerSettings.printMode === 'text' ? 'Plain Text' : 'Monochrome Image'}
                </strong>{' '}
                &middot; Copies: <strong className="text-[#1c1917]">{printerSettings.copies}</strong> &middot; Margin:{' '}
                <strong className="text-[#1c1917]">{printerSettings.printMarginMm}mm</strong> &middot; Baud:{' '}
                <strong className="text-[#1c1917]">{printerSettings.serialBaudRate}</strong>
              </span>
              <Link
                href="/printer/settings"
                className="inline-flex items-center gap-1 font-bold text-[#FF5200] hover:underline"
              >
                <Settings className="h-3 w-3" />
                <span>Printer Settings</span>
              </Link>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-[#D94A43] flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {printNotice && (
            <div className="rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5 text-xs font-semibold text-[#269B62] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              <span>{printNotice}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handlePrint}
            disabled={printing || loading || !sheetData}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] py-3.5 px-5 text-xs font-black uppercase tracking-wider text-white shadow-md shadow-[#FF5200]/25 disabled:opacity-50 transition active:scale-[0.99]"
          >
            {printing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
            <span>{printing ? 'Printing 80mm Datasheet...' : 'Print 80mm Datasheet'}</span>
          </button>
        </div>

        {sheetData && (
          <div className="rounded-3xl bg-white border border-[#e7e5e4] overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-[#e7e5e4] flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-[#1c1917]">
                  Sold Items Summary ({sheetData.orders_count} Orders)
                </h3>
                <p className="text-[11px] text-[#57534e] mt-0.5">{sheetData.date_label}</p>
              </div>
              <span className="font-mono text-sm font-black text-[#FF5200]">
                Total: ₹{(sheetData.total_income_paise / 100).toFixed(2)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#fafaf9] text-[#57534e] border-b border-[#e7e5e4]">
                  <tr>
                    <th className="px-5 py-3 font-bold">Item</th>
                    <th className="px-4 py-3 font-bold text-right">Count</th>
                    <th className="px-4 py-3 font-bold text-right">Unit Rate</th>
                    <th className="px-5 py-3 font-bold text-right">Total Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7e5e4]">
                  {sheetData.items.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-8 text-center text-[#78716c]">
                        No sold items recorded for this period.
                      </td>
                    </tr>
                  ) : (
                    sheetData.items.map((row) => (
                      <tr key={`${row.item_name}-${row.unit_price}`}>
                        <td className="px-5 py-3 font-semibold text-[#1c1917]">{row.item_name}</td>
                        <td className="px-4 py-3 font-mono text-right text-[#1c1917]">{row.count}</td>
                        <td className="px-4 py-3 font-mono text-right text-[#57534e]">
                          ₹{(row.unit_price / 100).toFixed(0)}
                        </td>
                        <td className="px-5 py-3 font-mono font-bold text-right text-[#1c1917]">
                          ₹{(row.total_rate / 100).toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="lg:col-span-5">
        <div className="rounded-3xl bg-white border border-[#e7e5e4] p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-[#1c1917]">
              80mm Black &amp; White Preview
            </h3>
            <span className="rounded-full bg-[#fafaf9] border border-[#e7e5e4] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#57534e]">
              80mm Roll
            </span>
          </div>

          <div className="rounded-2xl bg-[#F4F4F5] p-4 flex justify-center">
            {loading ? (
              <div className="py-16 flex flex-col items-center gap-2 text-[#57534e]">
                <Loader2 className="h-6 w-6 animate-spin text-[#FF5200]" />
                <span className="text-xs font-semibold">Rendering preview...</span>
              </div>
            ) : previewPngUrl ? (
              <div className="w-[74mm] max-w-full bg-white shadow-md border border-stone-200 p-2">
                <img
                  src={previewPngUrl}
                  alt="80mm Datasheet Preview"
                  className="w-full h-auto block"
                />
              </div>
            ) : (
              <div className="py-16 text-xs text-[#78716c]">No preview loaded</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
