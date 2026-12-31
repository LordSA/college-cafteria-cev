'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import { loadPrinterSettings, savePrinterSettings, type PrinterSettingsConfig } from '../../lib/printerSettings';
import {
  renderThermalReceiptPng,
  buildThermalPlainTextLines,
  printCanvasViaEscPosIfPaired,
  printTextViaEscPosIfPaired,
  getPairedDirectPrinters,
  getPreloadedLogoDataUrl,
  delayUnthrottledMs,
  type PairedDirectPrinter,
  type ThermalReceiptRenderInput,
} from '../../lib/thermalReceipt';
import {
  Printer,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Receipt,
  Check,
  QrCode,
} from 'lucide-react';
import {
  connectSerialScanner,
  extractSerialPortUsbIds,
  formatSerialPortLabel,
  isWebSerialSupported,
  type SerialScannerStatus,
} from '../../lib/serialScanner';

interface PrintedBill {
  id: string;
  order_number: string;
  total: number;
  customer_name: string;
  timestamp: string;
  items_count: number;
  payment_status: string;
  payment_method: string;
}

interface ReceiptDetails {
  id?: string;
  receipt_id?: string;
  order_id?: string;
  order_number: string;
  order_stage: string;
  created_at: string;
  paid_at?: string | null;
  collected_at?: string | null;
  subtotal?: number;
  total?: number;
  payment_method?: string;
  payment_status?: string;
  customer?: {
    id?: string;
    display_name?: string;
    name?: string;
    account_type?: string;
  };
  canteen?: {
    name?: string;
    campus?: string;
    notice?: string;
  };
  items?: Array<{
    id?: string;
    menu_item_id?: string | null;
    item_name?: string;
    name?: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  financials?: {
    subtotal?: number;
    tax?: number;
    total?: number;
    payment_method?: string;
    payment_status?: string;
  };
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export default function PrinterKioskPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, loading: authLoading, session, canScanQr, role } = useAdminAuth();

  const [scanToken, setScanToken] = useState('');
  const [processing, setProcessing] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptDetails | null>(null);
  const [recentBills, setRecentBills] = useState<PrintedBill[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [settings, setSettings] = useState<PrinterSettingsConfig>(loadPrinterSettings);
  const [receiptPngUrl, setReceiptPngUrl] = useState<string | null>(null);
  const [pairedPrinters, setPairedPrinters] = useState<PairedDirectPrinter[]>([]);
  const [preloadedLogoUrl, setPreloadedLogoUrl] = useState<string | null>(null);
  const [serialSupported, setSerialSupported] = useState(true);
  const [serialScannerStatus, setSerialScannerStatus] = useState<SerialScannerStatus>('disconnected');
  const [serialScannerReconnectKey, setSerialScannerReconnectKey] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const printAreaRef = useRef<HTMLDivElement>(null);
  const receiptCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderedReceiptKeyRef = useRef<string>('');
  const settingsRef = useRef<PrinterSettingsConfig>(settings);
  const processingRef = useRef(false);
  const lastScannedRef = useRef<{ token: string; at: number } | null>(null);
  const processTokenRef = useRef<(rawToken: string) => Promise<void>>(async () => {});
  const serialDisconnectRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    setSerialSupported(isWebSerialSupported());
    getPairedDirectPrinters().then(setPairedPrinters);
    getPreloadedLogoDataUrl().then(setPreloadedLogoUrl);
  }, []);

  const toThermalInput = useCallback((receipt: ReceiptDetails): ThermalReceiptRenderInput => {
    const totalAmount = receipt.financials?.total ?? receipt.total ?? 0;
    const paymentMethod = receipt.financials?.payment_method ?? receipt.payment_method ?? 'razorpay';
    const paymentStatus = (receipt.financials?.payment_status ?? receipt.payment_status ?? 'paid').toLowerCase();
    const isPaid = paymentStatus === 'paid';
    const rawItemsList = Array.isArray(receipt.items) ? receipt.items : [];
    const expectedSubtotal = receipt.financials?.subtotal ?? receipt.subtotal ?? totalAmount;
    const rawItemsSum = rawItemsList.reduce((acc, it) => acc + Number(it.line_total || 0), 0);
    let itemsList = rawItemsList;
    if (expectedSubtotal > 0 && rawItemsSum > expectedSubtotal && rawItemsList.length > 1) {
      const seenItemKeys = new Set<string>();
      const deduped = rawItemsList.filter((it) => {
        const key = it.menu_item_id
          ? `menu:${it.menu_item_id}`
          : `sig:${String(it.item_name || it.name || '').trim().toLowerCase()}:${Number(it.unit_price || 0)}:${Number(it.quantity || 0)}:${Number(it.line_total || 0)}`;
        if (seenItemKeys.has(key)) return false;
        seenItemKeys.add(key);
        return true;
      });
      if (deduped.length < rawItemsList.length) {
        itemsList = deduped;
      }
    }
    const customerName = receipt.customer?.display_name || receipt.customer?.name || 'Customer';
    const timeSource = receipt.collected_at || receipt.created_at || new Date().toISOString();
    const currentDateLabel = new Date().toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    return {
      orderNumber: receipt.order_number,
      customerName,
      dateLabel: currentDateLabel,
      timeLabel: new Date(timeSource).toLocaleTimeString(),
      items: itemsList.map((it) => ({
        name: it.item_name || it.name || 'Item',
        quantity: it.quantity,
        unitPrice: it.unit_price,
        lineTotal: it.line_total,
      })),
      total: totalAmount,
      isPaid,
      paymentMethod,
      orderStage: receipt.order_stage || 'COLLECTED',
      footerNotice: settings.footerNotice,
      logoSrc: '/logo/logo_bl.svg',
    };
  }, [settings.footerNotice]);

  const waitForPrintAreaReady = useCallback(async (printMode: string, expectedPngUrl?: string | null) => {
    await new Promise<void>((resolve) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        delayUnthrottledMs(60).then(resolve);
        return;
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });

    if (printMode === 'text' || !printAreaRef.current) {
      await delayUnthrottledMs(40);
      return;
    }

    const imgs = Array.from(printAreaRef.current.querySelectorAll('img'));
    await Promise.all(
      imgs.map(async (img) => {
        if (expectedPngUrl && img.getAttribute('src') !== expectedPngUrl) {
          img.setAttribute('src', expectedPngUrl);
        }
        if (typeof img.decode === 'function') {
          try {
            await img.decode();
            return;
          } catch {}
        }
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            delayUnthrottledMs(300).then(resolve);
          });
        }
      })
    );
    await delayUnthrottledMs(40);
  }, []);

  const triggerThermalPrint = useCallback(
    async (
      canvasOverride?: HTMLCanvasElement | null,
      plainTextOverride?: string,
      pngUrlOverride?: string | null
    ) => {
      const currentSettings = settingsRef.current;
      const targetCanvas = canvasOverride || receiptCanvasRef.current;
      const targetText =
        plainTextOverride ??
        (activeReceipt ? buildThermalPlainTextLines(toThermalInput(activeReceipt)) : '');

      const isSystemDriver =
        !currentSettings.selectedPrinterId ||
        currentSettings.selectedPrinterId === 'default-system' ||
        currentSettings.selectedPrinterId === 'system-default';

      const tryDirectEscPos = async () => {
        if (currentSettings.printMode === 'text' && targetText) {
          return printTextViaEscPosIfPaired(
            targetText,
            currentSettings.selectedPrinterId,
            currentSettings.copies,
            currentSettings.serialBaudRate
          );
        }
        if (targetCanvas) {
          return printCanvasViaEscPosIfPaired(
            targetCanvas,
            currentSettings.selectedPrinterId,
            currentSettings.copies,
            currentSettings.serialBaudRate
          );
        }
        return { ok: false, error: 'Receipt bitmap is not ready yet.' };
      };

      if (currentSettings.printDispatchMode === 'direct_hardware') {
        const res = await tryDirectEscPos();
        if (!res.ok) {
          setErrorMessage(
            res.error ||
              'Direct USB/Serial thermal printer is not paired or unreachable. Pair your printer in Printer Settings or switch dispatch mode to Auto / Spool.'
          );
        }
        return;
      }

      if (currentSettings.printDispatchMode === 'system_spooler') {
        await waitForPrintAreaReady(currentSettings.printMode, pngUrlOverride);
        window.print();
        return;
      }

      if (!isSystemDriver || currentSettings.printDispatchMode === 'auto') {
        const hasPaired = !isSystemDriver || pairedPrinters.length > 0;
        if (hasPaired) {
          const directRes = await tryDirectEscPos();
          if (directRes.ok) return;
          if (directRes.usbDriverLocked || !isSystemDriver) {
            if (directRes.error) {
              setErrorMessage(directRes.error);
            }
          }
        }
      }

      await waitForPrintAreaReady(currentSettings.printMode, pngUrlOverride);
      window.print();
    },
    [activeReceipt, pairedPrinters.length, toThermalInput, waitForPrintAreaReady]
  );

  useEffect(() => {
    let cancelled = false;
    if (!activeReceipt) {
      renderedReceiptKeyRef.current = '';
      setReceiptPngUrl(null);
      receiptCanvasRef.current = null;
      return;
    }

    const renderKey = `${activeReceipt.order_number}|${settings.printMarginMm}`;
    if (renderedReceiptKeyRef.current === renderKey && receiptCanvasRef.current) {
      return;
    }

    const thermalInput = toThermalInput(activeReceipt);
    renderThermalReceiptPng(thermalInput, settings.printMarginMm).then(({ dataUrl, canvas }) => {
      if (!cancelled) {
        renderedReceiptKeyRef.current = renderKey;
        receiptCanvasRef.current = canvas;
        setReceiptPngUrl(dataUrl);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeReceipt, toThermalInput, settings.printMarginMm]);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canScanQr) {
        router.replace(getAdminRoleHomePath(role));
      }
    }
  }, [adminUser, isUnauthorized, canScanQr, role, authLoading, router]);

  useEffect(() => {
    const sync = () => setSettings(loadPrinterSettings());
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (settings.autoFocusScanner && inputRef.current) {
      inputRef.current.focus();
    }
  }, [processing, activeReceipt, settings.autoFocusScanner]);

  const processScannedToken = useCallback(async (rawToken: string) => {
    const token = rawToken.trim().replace(/^#/, '');
    if (!token || !session?.access_token || processingRef.current) return;

    const nowMs = Date.now();
    if (
      lastScannedRef.current &&
      lastScannedRef.current.token === token &&
      nowMs - lastScannedRef.current.at < 3500
    ) {
      return;
    }
    lastScannedRef.current = { token, at: nowMs };

    processingRef.current = true;
    setProcessing(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const collectRes = await fetch(`${API_BASE_URL}/api/v1/admin/orders/collect-qr`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ qr_token: token }),
      });

      const collectJson = await collectRes.json();

      if (!collectRes.ok || !collectJson.success) {
        throw new Error(collectJson.error?.message || 'Failed to verify and collect QR order');
      }

      const orderData = collectJson.data?.order || collectJson.data;
      const orderId = orderData?.id;

      if (!orderId) {
        throw new Error('Order verification succeeded but order identifier is missing');
      }

      const receiptRes = await fetch(`${API_BASE_URL}/api/v1/admin/orders/${orderId}/receipt`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      const receiptJson = await receiptRes.json();
      let resolvedReceipt: ReceiptDetails | null = null;

      if (receiptRes.ok && receiptJson.success && receiptJson.data) {
        resolvedReceipt = receiptJson.data as ReceiptDetails;
      } else {
        resolvedReceipt = {
          id: orderId,
          order_id: orderId,
          order_number: orderData.order_number || token,
          order_stage: orderData.order_stage || 'COLLECTED',
          created_at: orderData.created_at || new Date().toISOString(),
          collected_at: orderData.collected_at || new Date().toISOString(),
          subtotal: orderData.subtotal ?? orderData.total ?? 0,
          total: orderData.total ?? 0,
          payment_method: orderData.payment_method || 'razorpay',
          payment_status: orderData.payment_status || 'unpaid',
          customer: {
            display_name: orderData.customer_name || 'Customer',
            account_type: orderData.customer_account_type || 'student',
          },
          canteen: {
            name: 'Cafteria College Canteen',
            campus: 'Campus Main Facility',
          },
          items: Array.isArray(orderData.items) ? orderData.items : [],
        };
      }

      if (resolvedReceipt) {
        const totalAmount = resolvedReceipt.financials?.total ?? resolvedReceipt.total ?? 0;
        const paymentMethod = resolvedReceipt.financials?.payment_method ?? resolvedReceipt.payment_method ?? 'razorpay';
        const paymentStatus = resolvedReceipt.financials?.payment_status ?? resolvedReceipt.payment_status ?? 'paid';
        const customerName = resolvedReceipt.customer?.display_name || resolvedReceipt.customer?.name || 'Customer';
        const receiptItems = Array.isArray(resolvedReceipt.items) ? resolvedReceipt.items : [];

        setActiveReceipt(resolvedReceipt);

        const newBill: PrintedBill = {
          id: resolvedReceipt.id || resolvedReceipt.order_id || orderId,
          order_number: resolvedReceipt.order_number,
          total: totalAmount,
          customer_name: customerName,
          timestamp: new Date().toLocaleTimeString(),
          items_count: receiptItems.reduce((sum, it) => sum + Number(it.quantity || 1), 0),
          payment_status: paymentStatus,
          payment_method: paymentMethod,
        };

        setRecentBills((prev) => [newBill, ...prev.slice(0, 19)]);
        setStatusMessage(`Order #${resolvedReceipt.order_number} verified and collected successfully`);

        const inputPayload = toThermalInput(resolvedReceipt);
        const { dataUrl, canvas } = await renderThermalReceiptPng(
          inputPayload,
          settingsRef.current.printMarginMm
        );
        renderedReceiptKeyRef.current = `${resolvedReceipt.order_number}|${settingsRef.current.printMarginMm}`;
        receiptCanvasRef.current = canvas;
        setReceiptPngUrl(dataUrl);

        if (settingsRef.current.autoPrint) {
          const textPayload = buildThermalPlainTextLines(inputPayload);
          await triggerThermalPrint(canvas, textPayload, dataUrl);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error communicating with collection terminal');
    } finally {
      processingRef.current = false;
      setScanToken('');
      setProcessing(false);
      if (settingsRef.current.autoFocusScanner && inputRef.current) {
        inputRef.current.focus();
      }
    }
  }, [session?.access_token, toThermalInput, triggerThermalPrint]);

  useEffect(() => {
    processTokenRef.current = processScannedToken;
  }, [processScannedToken]);

  useEffect(() => {
    const isComScannerConfigured =
      Boolean(settings.selectedScannerId?.startsWith('serial-scan:')) ||
      settings.scannerUsbVendorId !== null;
    if (!isComScannerConfigured || !settings.scannerAutoConnect) {
      setSerialScannerStatus('disconnected');
      return;
    }

    let cancelled = false;

    connectSerialScanner({
      scannerId: settings.selectedScannerId,
      usbVendorId: settings.scannerUsbVendorId,
      usbProductId: settings.scannerUsbProductId,
      printerId: settings.selectedPrinterId,
      baudRate: settings.scannerBaudRate,
      onScan: (scanned) => {
        if (cancelled || processingRef.current) return;
        setScanToken(scanned);
        void processTokenRef.current(scanned);
      },
      onStatus: (status, message) => {
        if (cancelled) return;
        setSerialScannerStatus(status);
        if (status === 'connected') {
          setErrorMessage(null);
        } else if ((status === 'error' || status === 'disconnected') && message) {
          setErrorMessage(message);
        }
      },
      onCableReconnect: () => {
        if (!cancelled) {
          setSerialScannerReconnectKey((k) => k + 1);
        }
      },
    }).then((stop) => {
      if (cancelled) {
        void stop();
      } else {
        serialDisconnectRef.current = stop;
      }
    });

    return () => {
      cancelled = true;
      const stopFn = serialDisconnectRef.current;
      serialDisconnectRef.current = null;
      if (stopFn) {
        void stopFn();
      }
    };
  }, [
    settings.selectedScannerId,
    settings.scannerUsbVendorId,
    settings.scannerUsbProductId,
    settings.selectedPrinterId,
    settings.scannerBaudRate,
    settings.scannerAutoConnect,
    serialScannerReconnectKey,
  ]);

  const handlePairComScanner = async () => {
    if (!isWebSerialSupported()) {
      setErrorMessage('Web Serial API (navigator.serial) is not supported in this browser or WebView.');
      return;
    }
    const nav = navigator as any;
    try {
      const chosenPort = await nav.serial.requestPort();
      const ports: any[] = await nav.serial.getPorts();
      const idx = Math.max(0, ports.findIndex((p) => p === chosenPort));
      const { usbVendorId, usbProductId } = extractSerialPortUsbIds(chosenPort);
      const scannerId = `serial-scan:${idx}`;
      const scannerName = formatSerialPortLabel(chosenPort, idx, 'QR Scanner');
      const next: PrinterSettingsConfig = {
        ...settingsRef.current,
        detectedScannerName: scannerName,
        selectedScannerId: scannerId,
        selectedScannerName: scannerName,
        scannerUsbVendorId: usbVendorId,
        scannerUsbProductId: usbProductId,
        scannerAutoConnect: true,
      };
      setSettings(next);
      savePrinterSettings(next);
      setSerialScannerReconnectKey((k) => k + 1);
      setErrorMessage(null);
    } catch {}
  };

  const handleDisconnectComScanner = async () => {
    const stopFn = serialDisconnectRef.current;
    serialDisconnectRef.current = null;
    if (stopFn) {
      await stopFn();
    }
    const next: PrinterSettingsConfig = {
      ...settingsRef.current,
      scannerAutoConnect: false,
    };
    setSettings(next);
    savePrinterSettings(next);
    setSerialScannerStatus('disconnected');
  };

  const handleScanSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await processScannedToken(scanToken);
  };

  const thermalInput = activeReceipt ? toThermalInput(activeReceipt) : null;
  const plainTextReceipt = thermalInput ? buildThermalPlainTextLines(thermalInput) : '';

  if (authLoading || !adminUser || isUnauthorized || !canScanQr) {
    return <AdminPageSkeleton variant="table" />;
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 print:block print:bg-white print:min-h-0">
      <style>{`
        @page {
          size: 80mm auto;
          margin: 0mm;
        }
        @media print {
          html, body {
            width: 80mm !important;
            min-width: 80mm !important;
            max-width: 80mm !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
      <div ref={printAreaRef} className="hidden print:block w-[74mm] max-w-[74mm] bg-white text-black m-0 p-0 pb-[12mm]">
        {activeReceipt && Array.from({ length: settings.copies }).map((_, copyIdx) => (
          <div
            key={copyIdx}
            className={`w-full bg-white text-black ${copyIdx < settings.copies - 1 ? 'break-after-page pb-4' : ''}`}
          >
            {settings.printMode === 'text' ? (
              <pre className="m-0 p-1 font-mono text-[10px] leading-snug whitespace-pre text-black bg-white">
                {plainTextReceipt}
              </pre>
            ) : receiptPngUrl ? (
              <img
                src={receiptPngUrl}
                alt={`Receipt ${activeReceipt.order_number}`}
                className="w-full h-auto block"
              />
            ) : (
              <pre className="m-0 p-1 font-mono text-[10px] leading-snug whitespace-pre text-black bg-white">
                {plainTextReceipt}
              </pre>
            )}
          </div>
        ))}
      </div>
      <div className="flex-1 flex flex-col min-w-0 print:hidden">
        <main className="flex-1 pt-6 pb-20 md:py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-[#e7e5e4] gap-4 print:hidden">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-[#1c1917] tracking-tight">
                  Printer Dashboard
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="text-[11px] font-bold text-[#57534e]" htmlFor="activePrinterSelect">
                Printer:
              </label>
              <select
                id="activePrinterSelect"
                value={settings.selectedPrinterId}
                onChange={(e) => {
                  const chosenId = e.target.value;
                  const matched = pairedPrinters.find((p) => p.id === chosenId);
                  const next: PrinterSettingsConfig = {
                    ...settings,
                    selectedPrinterId: chosenId,
                    selectedPrinterName:
                      matched?.name || 'System Print Driver (80mm Default)',
                  };
                  setSettings(next);
                  savePrinterSettings(next);
                }}
                className="rounded-xl border border-[#e7e5e4] bg-white px-3 py-1.5 text-xs font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none max-w-[240px]"
              >
                <option value="default-system">System Print Driver (80mm Default)</option>
                {pairedPrinters.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.transport.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 print:mt-0 print:block">
            <div className="lg:col-span-7 space-y-6 print:hidden">
              <div className="rounded-3xl bg-white border border-[#e7e5e4] p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#e7e5e4]">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#1c1917]">
                      Manual Printer
                    </h2>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        serialScannerStatus === 'connected'
                          ? 'bg-green-50 border-green-200 text-[#269B62]'
                          : 'bg-stone-100 border-[#e7e5e4] text-[#57534e]'
                      }`}
                    >
                      {serialScannerStatus === 'connected'
                        ? `Connected (${settings.scannerBaudRate})`
                        : serialScannerStatus === 'connecting'
                          ? 'Connecting...'
                          : 'Disconnected'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {serialScannerStatus === 'connected' ? (
                      <button
                        type="button"
                        onClick={handleDisconnectComScanner}
                        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-1 text-[11px] font-bold text-[#D94A43] transition"
                      >
                        <span>Disconnect</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handlePairComScanner}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-3 py-1 text-[11px] font-bold text-white shadow-xs transition"
                      >
                        <QrCode className="h-3 w-3" />
                        <span>Connect QR Scanner</span>
                      </button>
                    )}
                  </div>
                </div>

                {!serialSupported && (
                  <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] font-semibold text-amber-800">
                    Web Serial API (`navigator.serial`) is not supported in this browser or WebView. Use desktop Chrome or Edge over HTTPS / localhost for background USB-COM scanner capture.
                  </div>
                )}

                <form onSubmit={handleScanSubmit} className="mt-6 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#57534e] mb-2 uppercase tracking-wider text-[10px]">
                      Order ID
                    </label>
                    <input
                      ref={inputRef}
                      type="text"
                      value={scanToken}
                      onChange={(e) => setScanToken(e.target.value)}
                      placeholder="Type the order id"
                      disabled={processing}
                      className="w-full text-base sm:text-lg font-mono px-4 py-3.5 rounded-full bg-[#fafaf9] border-2 border-[#e7e5e4] focus:border-[#FF5200] focus:bg-white focus:outline-none transition-all shadow-inner"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={processing || !scanToken.trim()}
                    className="w-full flex items-center justify-center gap-2 py-3.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] text-white font-bold text-sm shadow-md shadow-[#FF5200]/20 transition-all active:scale-[0.99] disabled:opacity-50"
                  >
                    {processing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Processing..</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-4 w-4 stroke-[3]" />
                        <span>Verify</span>
                      </>
                    )}
                  </button>
                </form>

                {statusMessage && (
                  <div className="mt-4 p-4 rounded-2xl bg-green-50 border border-green-200 flex items-center gap-3 text-xs font-semibold text-[#269B62]">
                    <CheckCircle2 className="h-5 w-5 flex-shrink-0" />
                    <span>{statusMessage}</span>
                  </div>
                )}

                {errorMessage && (
                  <div className="mt-4 p-4 rounded-2xl bg-red-50 border border-red-200 flex items-center gap-3 text-xs font-semibold text-[#D94A43]">
                    <AlertCircle className="h-5 w-5 flex-shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}
              </div>

              <div className="rounded-3xl bg-white border border-[#e7e5e4] p-6 shadow-xs">
                <h2 className="text-sm font-bold text-[#1c1917] pb-4 border-b border-[#e7e5e4] flex items-center justify-between">
                  <span>Recent Prints</span>
                  <span className="text-xs font-normal text-[#78716c]">{recentBills.length} printed today</span>
                </h2>

                <div className="mt-4 divide-y divide-[#e7e5e4] max-h-64 overflow-y-auto no-scrollbar">
                  {recentBills.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#78716c]">
                      No orders scanned or bills printed in this session yet.
                    </div>
                  ) : (
                    recentBills.map((bill) => (
                      <div key={bill.id + bill.timestamp} className="py-3 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-[#1c1917]">#{bill.order_number}</span>
                          <span className="ml-2 text-[#78716c]">{bill.customer_name}</span>
                          <div className="text-[10px] text-[#78716c] mt-0.5">
                            {bill.items_count} items • {bill.timestamp}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-bold text-[#1c1917]">₹{(bill.total / 100).toFixed(2)}</span>
                          <span className={`block text-[10px] font-semibold ${bill.payment_status === 'paid' ? 'text-[#269B62]' : 'text-[#FF5200]'}`}>
                            {bill.payment_status === 'paid' ? 'COLLECTED' : 'COLLECTED • PAY LATER'}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="sticky top-20 rounded-3xl bg-white border border-[#e7e5e4] p-6 shadow-sm">
                <div className="flex items-center justify-between pb-4 border-b border-[#e7e5e4]">
                  <h2 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                    <span>Bill Preview ({settings.paperWidthMm}mm)</span>
                  </h2>
                  {activeReceipt && (
                    <button
                      onClick={() => triggerThermalPrint()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black text-white text-xs font-bold hover:bg-neutral-800 transition shadow-xs"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Print ({settings.copies}x)</span>
                    </button>
                  )}
                </div>

                {activeReceipt && thermalInput ? (
                  <div className="mt-6 w-full max-w-[74mm] mx-auto bg-white border border-black overflow-hidden shadow-xs">
                    {settings.printMode === 'text' ? (
                      <pre className="p-2 font-mono text-[10px] leading-snug whitespace-pre overflow-x-hidden text-black bg-white">
                        {plainTextReceipt}
                      </pre>
                    ) : receiptPngUrl ? (
                      <img
                        src={receiptPngUrl}
                        alt={`Bill preview for ${activeReceipt.order_number}`}
                        className="w-full h-auto block bg-white"
                      />
                    ) : (
                      <div className="p-4 font-mono text-[11px] text-black bg-white space-y-3">
                        <div className="border-b border-dashed border-black pb-3 text-center space-y-1">
                          <img src={preloadedLogoUrl || '/logo/logo_bl.svg'} alt="icon" className="h-8 w-full object-contain grayscale contrast-200" />
                          <h1 className="text-sm font-extrabold tracking-tight text-black uppercase">
                            Cafeteria CEV
                          </h1>
                          <p className="text-[10px] font-bold text-black uppercase">Receipt</p>
                        </div>

                        <div className="text-[10px] space-y-1 pb-2.5 border-b border-dashed border-black text-black">
                          <div className="flex justify-between">
                            <span>Order #:</span>
                            <span className="font-bold">{thermalInput.orderNumber}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Customer:</span>
                            <span className="font-bold">{thermalInput.customerName}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Date:</span>
                            <span className="font-bold">{thermalInput.dateLabel}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Time:</span>
                            <span className="font-bold">{thermalInput.timeLabel}</span>
                          </div>
                        </div>

                        <div className="space-y-1.5 pb-2.5 border-b border-dashed border-black text-black">
                          <div className="flex justify-between text-[9px] font-bold uppercase">
                            <span>Item</span>
                            <span>Qty x Rate</span>
                            <span>Total</span>
                          </div>
                          {thermalInput.items.map((it, idx) => (
                            <div key={idx} className="flex justify-between text-[10px]">
                              <span className="max-w-[110px] truncate">{it.name}</span>
                              <span>{it.quantity} x ₹{(it.unitPrice / 100).toFixed(0)}</span>
                              <span className="font-bold">₹{(it.lineTotal / 100).toFixed(2)}</span>
                            </div>
                          ))}
                        </div>

                        <div className="space-y-1 pt-1 text-xs text-black">
                          <div className="flex justify-between font-black text-sm">
                            <span>{thermalInput.isPaid ? 'TOTAL PAID:' : 'TOTAL (PAY LATER):'}</span>
                            <span>₹{(thermalInput.total / 100).toFixed(2)}</span>
                          </div>
                        </div>

                        <div className="text-center pt-2 text-[9px] text-black border-t border-dashed border-black">
                          {settings.footerNotice}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-8 py-16 text-center space-y-3">
                    <Receipt className="h-10 w-10 text-[#CCCCCC] mx-auto" />
                    <p className="text-xs text-[#78716c]">
                      Scan a customer QR code to view and print the 80mm thermal receipt.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
        <div>
          <Footer />
        </div>
      </div>
    </div>
  );
}
