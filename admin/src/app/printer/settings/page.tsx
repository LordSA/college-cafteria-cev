'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../../components/Footer';
import { AdminSidebar } from '../../../components/AdminSidebar';
import { useAdminAuth } from '../../../context/AdminAuthContext';
import {
  loadPrinterSettings,
  savePrinterSettings,
  type PrinterSettingsConfig,
} from '../../../lib/printerSettings';
import {
  renderThermalReceiptPng,
  buildThermalPlainTextLines,
  printCanvasViaEscPosIfPaired,
  printTextViaEscPosIfPaired,
  type ThermalReceiptRenderInput,
} from '../../../lib/thermalReceipt';
import {
  Printer,
  RefreshCw,
  Usb,
  QrCode,
  CheckCircle2,
  Loader2,
  Check,
  Camera,
  Keyboard,
} from 'lucide-react';

interface DetectedPrinterDevice {
  id: string;
  name: string;
  transport: 'system' | 'usb' | 'serial';
  detail: string;
}

interface DetectedScannerDevice {
  id: string;
  name: string;
  transport: 'hid' | 'usb' | 'serial' | 'camera' | 'keyboard_wedge';
  detail: string;
}

export default function PrinterSettingsPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, loading: authLoading, canScanQr, role } = useAdminAuth();

  const [config, setConfig] = useState<PrinterSettingsConfig>(loadPrinterSettings);
  const [printers, setPrinters] = useState<DetectedPrinterDevice[]>([
    {
      id: 'default-system',
      name: 'System Print Driver (Default)',
      transport: 'system',
      detail: 'OS thermal spooler • 80mm thermal roll',
    },
  ]);
  const [scanners, setScanners] = useState<DetectedScannerDevice[]>([]);
  const [scanningDevices, setScanningDevices] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [scannerTestValue, setScannerTestValue] = useState('');
  const [hidBurstInfo, setHidBurstInfo] = useState<string | null>(null);
  const [testPngUrl, setTestPngUrl] = useState<string | null>(null);
  const [testPrintError, setTestPrintError] = useState<string | null>(null);

  const keyTimestampsRef = useRef<number[]>([]);
  const lastDetectedBufferRef = useRef<string>('');

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.push('/login');
      } else if (isUnauthorized || (!canScanQr && role !== 'printer')) {
        router.push('/unauthorized');
      }
    }
  }, [adminUser, isUnauthorized, canScanQr, role, authLoading, router]);

  const detectDevices = useCallback(async () => {
    setScanningDevices(true);
    const detectedPrinters: DetectedPrinterDevice[] = [
      {
        id: 'default-system',
        name: 'System Print Driver (Default)',
        transport: 'system',
        detail: 'OS thermal spooler • 80mm thermal roll',
      },
    ];
    const detectedScanners: DetectedScannerDevice[] = [];

    const nav = navigator as any;

    if (nav.usb && typeof nav.usb.getDevices === 'function') {
      try {
        const usbDevices = await nav.usb.getDevices();
        for (const dev of usbDevices) {
          const label = dev.productName || dev.manufacturerName || `USB Device (${dev.vendorId}:${dev.productId})`;
          const lower = String(label).toLowerCase();
          const isScanner = lower.includes('scan') || lower.includes('barcode') || lower.includes('hid') || lower.includes('honeywell') || lower.includes('zebra');
          if (isScanner) {
            detectedScanners.push({
              id: `usb-scan:${dev.vendorId}:${dev.productId}`,
              name: label,
              transport: 'usb',
              detail: `USB Vendor 0x${Number(dev.vendorId).toString(16)}`,
            });
          } else {
            detectedPrinters.push({
              id: `usb:${dev.vendorId}:${dev.productId}`,
              name: label,
              transport: 'usb',
              detail: `USB Thermal/POS • 0x${Number(dev.vendorId).toString(16)}`,
            });
          }
        }
      } catch { }
    }

    if (nav.serial && typeof nav.serial.getPorts === 'function') {
      try {
        const ports = await nav.serial.getPorts();
        ports.forEach((port: any, index: number) => {
          const info = port.getInfo?.() || {};
          const suffix = info.usbVendorId ? `0x${Number(info.usbVendorId).toString(16)}` : `COM #${index + 1}`;
          detectedPrinters.push({
            id: `serial:${index}`,
            name: `Serial POS Printer (${suffix})`,
            transport: 'serial',
            detail: 'Serial/COM thermal link',
          });
        });
      } catch { }
    }

    if (nav.hid && typeof nav.hid.getDevices === 'function') {
      try {
        const hidDevices = await nav.hid.getDevices();
        for (const hid of hidDevices) {
          const label = hid.productName || `HID Scanner (${hid.vendorId}:${hid.productId})`;
          detectedScanners.push({
            id: `hid:${hid.vendorId}:${hid.productId}`,
            name: label,
            transport: 'hid',
            detail: 'USB HID Hardware Scanner',
          });
        }
      } catch { }
    }

    if (navigator?.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
      try {
        const mediaDevices = await navigator.mediaDevices.enumerateDevices();
        const cameras = mediaDevices.filter((d) => d.kind === 'videoinput');
        cameras.forEach((cam, idx) => {
          detectedScanners.push({
            id: `cam:${cam.deviceId || idx}`,
            name: cam.label || `Optical Camera Scanner #${idx + 1}`,
            transport: 'camera',
            detail: 'Video optical QR device',
          });
        });
      } catch { }
    }

    const saved = loadPrinterSettings();
    if (saved.detectedScannerName) {
      detectedScanners.unshift({
        id: 'keyboard-wedge-hid',
        name: saved.detectedScannerName,
        transport: 'keyboard_wedge',
        detail: 'Auto-detected HID hardware burst input',
      });
    }

    setPrinters(detectedPrinters);
    setScanners(detectedScanners);
    setScanningDevices(false);
  }, []);

  useEffect(() => {
    setConfig(loadPrinterSettings());
    detectDevices();
  }, [detectDevices]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const now = performance.now();
      if (e.key === 'Enter') {
        const times = keyTimestampsRef.current;
        if (times.length >= 4 && lastDetectedBufferRef.current.length >= 4) {
          let totalDelta = 0;
          for (let i = 1; i < times.length; i++) {
            totalDelta += times[i]! - times[i - 1]!;
          }
          const avgMs = Math.round(totalDelta / (times.length - 1));
          if (avgMs <= 75) {
            const scannerLabel = `HID Barcode/QR Scanner (${avgMs}ms/char)`;
            setHidBurstInfo(`Detected ${scannerLabel} — payload "${lastDetectedBufferRef.current}"`);
            setConfig((prev) => {
              const next = { ...prev, detectedScannerName: scannerLabel };
              savePrinterSettings(next);
              return next;
            });
            setScanners((prev) => {
              const withoutOld = prev.filter((s) => s.id !== 'keyboard-wedge-hid');
              return [
                {
                  id: 'keyboard-wedge-hid',
                  name: scannerLabel,
                  transport: 'keyboard_wedge',
                  detail: 'Auto-detected HID hardware burst input',
                },
                ...withoutOld,
              ];
            });
          }
        }
        keyTimestampsRef.current = [];
        lastDetectedBufferRef.current = '';
        return;
      }

      if (e.key.length === 1) {
        const times = keyTimestampsRef.current;
        if (times.length > 0 && now - times[times.length - 1]! > 150) {
          keyTimestampsRef.current = [now];
          lastDetectedBufferRef.current = e.key;
        } else {
          keyTimestampsRef.current.push(now);
          lastDetectedBufferRef.current += e.key;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handlePairUsbPrinter = async () => {
    const nav = navigator as any;
    if (!nav.usb?.requestDevice) {
      alert('Direct USB pairing requires Chrome/Edge over HTTPS or localhost. System Print Driver works with all installed OS printers.');
      return;
    }
    try {
      const device = await nav.usb.requestDevice({ filters: [] });
      if (device) {
        const name = device.productName || `USB Printer (0x${Number(device.vendorId).toString(16)})`;
        const id = `usb:${device.vendorId}:${device.productId}`;
        await detectDevices();
        setConfig((prev) => ({
          ...prev,
          selectedPrinterId: id,
          selectedPrinterName: name,
        }));
      }
    } catch { }
  };

  const handlePairSerialPrinter = async () => {
    const nav = navigator as any;
    if (!nav.serial?.requestPort) {
      alert('Serial port discovery requires Chrome/Edge over HTTPS or localhost.');
      return;
    }
    try {
      await nav.serial.requestPort();
      await detectDevices();
    } catch { }
  };

  const handlePairHidScanner = async () => {
    const nav = navigator as any;
    if (nav.hid?.requestDevice) {
      try {
        const devices = await nav.hid.requestDevice({ filters: [] });
        if (devices && devices.length > 0) {
          const scannerName = devices[0].productName || 'USB HID QR Scanner';
          setConfig((prev) => ({ ...prev, detectedScannerName: scannerName }));
          await detectDevices();
          return;
        }
      } catch { }
    }
    if (nav.usb?.requestDevice) {
      try {
        const dev = await nav.usb.requestDevice({ filters: [] });
        if (dev) {
          const scannerName = dev.productName || 'USB QR Scanner';
          setConfig((prev) => ({ ...prev, detectedScannerName: scannerName }));
          await detectDevices();
        }
      } catch { }
    }
  };

  const handleSave = () => {
    savePrinterSettings(config);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const testSlipInput: ThermalReceiptRenderInput = {
    orderNumber: 'CAF-TEST-80MM',
    customerName: config.selectedPrinterName.slice(0, 22),
    timeLabel: '80mm Thermal Roll',
    items: [
      { name: 'Calibration Sample', quantity: 1, unitPrice: 5000, lineTotal: 5000 },
    ],
    total: 5000,
    isPaid: true,
    paymentMethod: 'pay_later',
    orderStage: 'COLLECTED',
    footerNotice: config.footerNotice,
    logoSrc: '/logo/logo_bl.svg',
  };

  const handlePrintTestSlip = async () => {
    setTestPrintError(null);
    savePrinterSettings(config);
    const { dataUrl, canvas } = await renderThermalReceiptPng(testSlipInput, config.printMarginMm);
    setTestPngUrl(dataUrl);

    const isSystemDriver =
      !config.selectedPrinterId ||
      config.selectedPrinterId === 'default-system' ||
      config.selectedPrinterId === 'system-default';

    const tryDirect = async () => {
      if (config.printMode === 'text') {
        return printTextViaEscPosIfPaired(
          buildThermalPlainTextLines(testSlipInput),
          config.selectedPrinterId,
          config.copies,
          config.serialBaudRate
        );
      }
      return printCanvasViaEscPosIfPaired(
        canvas,
        config.selectedPrinterId,
        config.copies,
        config.serialBaudRate
      );
    };

    if (config.printDispatchMode === 'direct_hardware') {
      const res = await tryDirect();
      if (!res.ok) {
        setTestPrintError(
          res.error ||
            'No paired USB/Serial printer responded. Connect & pair a USB or Serial printer first, or switch Print Dispatch Method to Auto / Spool.'
        );
      }
      return;
    }

    if (config.printDispatchMode === 'system_spooler') {
      setTimeout(() => {
        window.print();
      }, 150);
      return;
    }

    if (!isSystemDriver) {
      const res = await tryDirect();
      if (res.ok) return;
      if (res.error) {
        setTestPrintError(res.error);
      }
    }

    setTimeout(() => {
      window.print();
    }, 150);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#252525] flex flex-col md:flex-row select-none print:block print:bg-white print:min-h-0">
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
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-6 pb-24 md:py-8 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full space-y-6 print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EEEEEE] pb-5">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-[#252525] tracking-tight">
                  Printer Settings
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2.5 self-start sm:self-auto">
              <button
                type="button"
                onClick={detectDevices}
                disabled={scanningDevices}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F47721] hover:bg-[#E06310] px-4 py-2 text-xs font-bold text-white shadow-xs transition active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scanningDevices ? 'animate-spin' : ''}`} />
                <span>Scan Devices</span>
              </button>
            </div>
          </div>

          {savedBanner && (
            <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-xs font-bold text-[#269B62] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              <span>Printer &amp; scanner configuration saved cleanly.</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              <div className="rounded-3xl bg-white border border-[#EEEEEE] p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEEEEE] pb-4">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#252525]">Detected Printers</h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePairUsbPrinter}
                      className="inline-flex items-center gap-1 rounded-full border border-[#EEEEEE] bg-[#FAFAFA] hover:border-[#F47721] px-2.5 py-1.5 text-[11px] font-bold text-[#252525] hover:text-[#F47721] transition"
                    >
                      <Usb className="h-3 w-3" />
                      <span>USB</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePairSerialPrinter}
                      className="inline-flex items-center gap-1 rounded-full border border-[#EEEEEE] bg-[#FAFAFA] hover:border-[#F47721] px-2.5 py-1.5 text-[11px] font-bold text-[#252525] hover:text-[#F47721] transition"
                    >
                      <span>Serial/COM</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {printers.map((printer) => {
                    const selected = config.selectedPrinterId === printer.id;
                    return (
                      <button
                        key={printer.id}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            selectedPrinterId: printer.id,
                            selectedPrinterName: printer.name,
                          }))
                        }
                        className={`w-full rounded-2xl border p-3.5 text-left flex items-center justify-between transition ${selected
                          ? 'bg-[#FFF7F0] border-[#F47721] shadow-xs'
                          : 'bg-[#FAFAFA] border-[#EEEEEE] hover:border-gray-300'
                          }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#252525]">{printer.name}</span>
                            <span className="rounded-full bg-white border border-[#EEEEEE] px-2 py-0.5 text-[9px] font-bold uppercase text-[#666666]">
                              {printer.transport}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#666666] mt-0.5">{printer.detail}</p>
                        </div>

                        {selected && (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#F47721] text-white">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-3xl bg-white border border-[#EEEEEE] p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEEEEE] pb-4">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#252525]">Scanner Devices</h2>
                  </div>

                  <button
                    type="button"
                    onClick={handlePairHidScanner}
                    className="inline-flex items-center gap-1 rounded-full border border-[#EEEEEE] bg-[#FAFAFA] hover:border-[#F47721] px-2.5 py-1.5 text-[11px] font-bold text-[#252525] hover:text-[#F47721] transition"
                  >
                    <Usb className="h-3 w-3" />
                    <span>USB</span>
                  </button>
                </div>

                {scanners.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#EEEEEE] bg-[#FAFAFA] p-4 text-center space-y-1.5">
                    <Keyboard className="h-6 w-6 text-[#888888] mx-auto" />
                    <p className="text-xs font-semibold text-[#666666]">
                      No USB/HID scanner yet.
                    </p>
                    <p className="text-[11px] text-[#888888]">
                      Scan any barcode/QR code into the test box below to auto-detect your keyboard-wedge scanner.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {scanners.map((sc) => (
                      <div
                        key={sc.id}
                        className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          {sc.transport === 'camera' ? (
                            <Camera className="h-4 w-4 text-[#269B62]" />
                          ) : (
                            <QrCode className="h-4 w-4 text-[#269B62]" />
                          )}
                          <div>
                            <div className="font-bold text-[#252525]">{sc.name}</div>
                            <div className="text-[10px] text-[#666666]">{sc.detail}</div>
                          </div>
                        </div>
                        <span className="rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-[#269B62]">
                          Detected
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2">
                  <label className="block text-[11px] font-bold text-[#666666] uppercase tracking-wider mb-1.5">
                    Scanner Check
                  </label>
                  <input
                    type="text"
                    value={scannerTestValue}
                    onChange={(e) => setScannerTestValue(e.target.value)}
                    placeholder="Focus here and scan any QR/barcode to detect hardware scanner..."
                    className="w-full rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] px-3.5 py-2.5 font-mono text-xs text-[#252525] focus:bg-white focus:border-[#F47721] focus:outline-none"
                  />
                  {hidBurstInfo && (
                    <p className="mt-1.5 text-[11px] font-bold text-[#269B62]">{hidBurstInfo}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-3xl bg-white border border-[#EEEEEE] p-6 shadow-xs space-y-5">
                <h2 className="text-sm font-bold text-[#252525] border-b border-[#EEEEEE] pb-3">
                  Print Settings
                </h2>

                <div className="rounded-2xl bg-[#FFF7F0] border border-[#F47721]/30 p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-[#252525] block">Print Paper Width</span>
                    <span className="text-[11px] text-[#666666]">Standard 80mm thermal roll</span>
                  </div>
                  <span className="font-mono font-black text-sm text-[#F47721]">
                    80mm
                  </span>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#252525] mb-1.5">
                    Print Dispatch Method
                  </span>
                  <div className="relative grid grid-cols-3 items-center w-full h-10 rounded-full bg-[#F4F4F5] p-1 border border-[#EEEEEE]">
                    <span
                      className={`absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full transition-transform duration-300 shadow-xs bg-[#F47721] ${
                        config.printDispatchMode === 'direct_hardware'
                          ? 'translate-x-full'
                          : config.printDispatchMode === 'system_spooler'
                            ? 'translate-x-[200%]'
                            : 'translate-x-0'
                      }`}
                    />
                    {(
                      [
                        { value: 'auto', label: 'Auto' },
                        { value: 'direct_hardware', label: 'Direct' },
                        { value: 'system_spooler', label: 'Spool' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            printDispatchMode: opt.value,
                          }))
                        }
                        className={`relative z-10 text-center text-xs font-bold cursor-pointer transition-colors ${
                          config.printDispatchMode === opt.value ? 'text-white' : 'text-[#666666]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#252525] mb-1.5">
                    Auto-Print After Scan
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, autoPrint: !prev.autoPrint }))}
                    className="relative grid grid-cols-2 items-center w-full h-10 rounded-full bg-[#F4F4F5] p-1 border border-[#EEEEEE] cursor-pointer transition-colors"
                  >
                    <span
                      className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${config.autoPrint
                        ? 'translate-x-0 bg-[#269B62]'
                        : 'translate-x-full bg-stone-500'
                        }`}
                    />
                    <span className={`relative z-10 text-center text-xs font-bold ${config.autoPrint ? 'text-white' : 'text-[#666666]'}`}>
                      Enabled
                    </span>
                    <span className={`relative z-10 text-center text-xs font-bold ${!config.autoPrint ? 'text-white' : 'text-[#666666]'}`}>
                      Manual Only
                    </span>
                  </button>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#252525] mb-1.5">
                    Scanner Auto-Focus Lock
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, autoFocusScanner: !prev.autoFocusScanner }))}
                    className="relative grid grid-cols-2 items-center w-full h-10 rounded-full bg-[#F4F4F5] p-1 border border-[#EEEEEE] cursor-pointer transition-colors"
                  >
                    <span
                      className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${config.autoFocusScanner
                        ? 'translate-x-0 bg-[#F47721]'
                        : 'translate-x-full bg-stone-500'
                        }`}
                    />
                    <span className={`relative z-10 text-center text-xs font-bold ${config.autoFocusScanner ? 'text-white' : 'text-[#666666]'}`}>
                      Locked
                    </span>
                    <span className={`relative z-10 text-center text-xs font-bold ${!config.autoFocusScanner ? 'text-white' : 'text-[#666666]'}`}>
                      Unlocked
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-semibold text-[#252525] mb-1.5">
                      Copies Per Print
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {([1, 2] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setConfig((prev) => ({ ...prev, copies: cnt }))}
                          className={`rounded-full py-2 text-xs font-bold border transition ${config.copies === cnt
                            ? 'bg-[#FFF7F0] border-[#F47721] text-[#F47721]'
                            : 'bg-[#FAFAFA] border-[#EEEEEE] text-[#666666]'
                            }`}
                        >
                          {cnt}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-[#252525] mb-1.5">
                      Roll Margin
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {[0, 2].map((margin) => (
                        <button
                          key={margin}
                          type="button"
                          onClick={() => setConfig((prev) => ({ ...prev, printMarginMm: margin }))}
                          className={`rounded-full py-2 text-xs font-bold border transition ${config.printMarginMm === margin
                            ? 'bg-[#FFF7F0] border-[#F47721] text-[#F47721]'
                            : 'bg-[#FAFAFA] border-[#EEEEEE] text-[#666666]'
                            }`}
                        >
                          {margin}mm
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#252525] mb-1.5">
                    Serial COM Baud Rate
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {([9600, 38400, 115200] as const).map((baud) => (
                      <button
                        key={baud}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, serialBaudRate: baud }))}
                        className={`rounded-full py-2 text-xs font-bold border transition ${
                          config.serialBaudRate === baud
                            ? 'bg-[#FFF7F0] border-[#F47721] text-[#F47721]'
                            : 'bg-[#FAFAFA] border-[#EEEEEE] text-[#666666]'
                        }`}
                      >
                        {baud}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#252525] mb-1.5">
                    Print Format Engine (B&amp;W Thermal)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, printMode: 'image' }))}
                      className={`rounded-full py-2 px-2 text-xs font-bold border transition ${config.printMode !== 'text'
                        ? 'bg-[#FFF7F0] border-[#F47721] text-[#F47721]'
                        : 'bg-[#FAFAFA] border-[#EEEEEE] text-[#666666]'
                        }`}
                    >
                      Exact Preview Image
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, printMode: 'text' }))}
                      className={`rounded-full py-2 px-2 text-xs font-bold border transition ${config.printMode === 'text'
                        ? 'bg-[#FFF7F0] border-[#F47721] text-[#F47721]'
                        : 'bg-[#FAFAFA] border-[#EEEEEE] text-[#666666]'
                        }`}
                    >
                      Text-Only Driver
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#252525] mb-1.5" htmlFor="footerNotice">
                    Receipt Footer Message
                  </label>
                  <input
                    id="footerNotice"
                    type="text"
                    value={config.footerNotice}
                    onChange={(e) => setConfig((prev) => ({ ...prev, footerNotice: e.target.value }))}
                    className="w-full rounded-xl border border-[#EEEEEE] bg-white px-3.5 py-2 text-xs text-[#252525] focus:border-[#F47721] focus:outline-none"
                  />
                </div>

                <div className="pt-3 border-t border-[#EEEEEE] flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleSave}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#F47721] hover:bg-[#E06310] py-2.5 text-xs font-black text-white shadow-md shadow-[#F47721]/20 transition active:scale-95"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Save Settings</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintTestSlip}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#EEEEEE] bg-white hover:bg-[#FAFAFA] py-2.5 text-xs font-bold text-[#252525] transition"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#F47721]" />
                    <span>Print 80mm Test Slip</span>
                  </button>

                  {testPrintError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-[#D94A43]">
                      {testPrintError}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>

        <div className="hidden print:block w-[74mm] max-w-[74mm] bg-white text-black m-0 p-0 pb-[12mm]">
          {config.printMode === 'text' ? (
            <pre className="m-0 p-1 font-mono text-[10px] leading-snug whitespace-pre text-black bg-white">
              {buildThermalPlainTextLines(testSlipInput)}
            </pre>
          ) : testPngUrl ? (
            <img src={testPngUrl} alt="80mm Test Slip" className="w-full h-auto block" />
          ) : (
            <pre className="m-0 p-1 font-mono text-[10px] leading-snug whitespace-pre text-black bg-white">
              {buildThermalPlainTextLines(testSlipInput)}
            </pre>
          )}
        </div>

        <div className="print:hidden">
          <Footer />
        </div>
      </div>
    </div>
  );
}
