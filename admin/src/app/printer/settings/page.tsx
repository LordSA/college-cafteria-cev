'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../../components/Footer';
import { AdminSidebar } from '../../../components/AdminSidebar';
import { AdminPageSkeleton } from '../../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../../context/AdminAuthContext';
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
  connectSerialScanner,
  extractSerialPortUsbIds,
  formatSerialPortLabel,
  isWebSerialSupported,
  type SerialScannerStatus,
} from '../../../lib/serialScanner';
import {
  Printer,
  RefreshCw,
  Usb,
  QrCode,
  CheckCircle2,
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
  const [serialSupported, setSerialSupported] = useState(true);
  const [serialScannerStatus, setSerialScannerStatus] = useState<SerialScannerStatus>('disconnected');
  const [serialScannerError, setSerialScannerError] = useState<string | null>(null);
  const [serialReconnectKey, setSerialReconnectKey] = useState(0);
  const [testPngUrl, setTestPngUrl] = useState<string | null>(null);
  const [testPrintError, setTestPrintError] = useState<string | null>(null);

  const serialDisconnectRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canScanQr && role !== 'printer') {
        router.replace(getAdminRoleHomePath(role));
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
          detectedScanners.push({
            id: `serial-scan:${index}`,
            name: formatSerialPortLabel(port, index, 'Serial Scanner'),
            transport: 'serial',
            detail: 'Serial/COM barcode & QR input',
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
    setSerialSupported(isWebSerialSupported());
    setConfig(loadPrinterSettings());
    detectDevices();
  }, [detectDevices]);

  useEffect(() => {
    const isComSelected =
      Boolean(config.selectedScannerId?.startsWith('serial-scan:')) ||
      config.scannerUsbVendorId !== null;
    if (!isComSelected || !config.scannerAutoConnect) {
      setSerialScannerStatus('disconnected');
      return;
    }

    let cancelled = false;

    connectSerialScanner({
      scannerId: config.selectedScannerId,
      usbVendorId: config.scannerUsbVendorId,
      usbProductId: config.scannerUsbProductId,
      printerId: config.selectedPrinterId,
      baudRate: config.scannerBaudRate,
      onScan: (token) => {
        if (cancelled) return;
        setScannerTestValue(token);
        setHidBurstInfo(`COM Serial Scan (${config.scannerBaudRate} baud, 8N1) — "${token}"`);
        setSerialScannerError(null);
      },
      onStatus: (status, message) => {
        if (cancelled) return;
        setSerialScannerStatus(status);
        setSerialScannerError(status === 'error' || (status === 'disconnected' && message) ? message || null : null);
      },
      onCableReconnect: () => {
        if (!cancelled) {
          setSerialReconnectKey((k) => k + 1);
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
    config.selectedScannerId,
    config.scannerUsbVendorId,
    config.scannerUsbProductId,
    config.selectedPrinterId,
    config.scannerBaudRate,
    config.scannerAutoConnect,
    serialReconnectKey,
  ]);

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
          const next = {
            ...config,
            detectedScannerName: scannerName,
            selectedScannerId: `hid:${devices[0].vendorId}:${devices[0].productId}`,
            selectedScannerName: scannerName,
          };
          setConfig(next);
          savePrinterSettings(next);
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
          const next = {
            ...config,
            detectedScannerName: scannerName,
            selectedScannerId: `usb-scan:${dev.vendorId}:${dev.productId}`,
            selectedScannerName: scannerName,
          };
          setConfig(next);
          savePrinterSettings(next);
          await detectDevices();
        }
      } catch { }
    }
  };

  const handleConnectSerialScanner = async () => {
    if (!isWebSerialSupported()) {
      setSerialScannerError('Web Serial API (navigator.serial) is not supported in this browser or WebView.');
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
        ...config,
        detectedScannerName: scannerName,
        selectedScannerId: scannerId,
        selectedScannerName: scannerName,
        scannerUsbVendorId: usbVendorId,
        scannerUsbProductId: usbProductId,
        scannerAutoConnect: true,
      };
      setConfig(next);
      savePrinterSettings(next);
      setSerialScannerError(null);
      setSerialReconnectKey((k) => k + 1);
      await detectDevices();
    } catch { }
  };

  const handleDisconnectSerialScanner = async () => {
    const stopFn = serialDisconnectRef.current;
    serialDisconnectRef.current = null;
    if (stopFn) {
      await stopFn();
    }
    const next: PrinterSettingsConfig = {
      ...config,
      scannerAutoConnect: false,
    };
    setConfig(next);
    savePrinterSettings(next);
    setSerialScannerStatus('disconnected');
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

  if (authLoading || !adminUser || isUnauthorized || (!canScanQr && role !== 'printer')) {
    return <AdminPageSkeleton variant="table" />;
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1c1917] flex flex-col md:flex-row select-none print:block print:bg-white print:min-h-0">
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
        <main className="flex-1 pt-6 pb-28 md:py-8 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full space-y-6 print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#e7e5e4] pb-5">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-[#1c1917] tracking-tight">
                  Printer Settings
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2.5 self-start sm:self-auto">
              <button
                type="button"
                onClick={detectDevices}
                disabled={scanningDevices}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-2 text-xs font-bold text-white shadow-xs transition active:scale-95 disabled:opacity-50"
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
              <div className="rounded-3xl bg-white border border-[#e7e5e4] p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e7e5e4] pb-4">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#1c1917]">Detected Printers</h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePairUsbPrinter}
                      className="inline-flex items-center gap-1 rounded-full border border-[#e7e5e4] bg-[#fafaf9] hover:border-[#FF5200] px-2.5 py-1.5 text-[11px] font-bold text-[#1c1917] hover:text-[#FF5200] transition"
                    >
                      <Usb className="h-3 w-3" />
                      <span>USB</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePairSerialPrinter}
                      className="inline-flex items-center gap-1 rounded-full border border-[#e7e5e4] bg-[#fafaf9] hover:border-[#FF5200] px-2.5 py-1.5 text-[11px] font-bold text-[#1c1917] hover:text-[#FF5200] transition"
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
                          ? 'bg-[#fff1ea] border-[#FF5200] shadow-xs'
                          : 'bg-[#fafaf9] border-[#e7e5e4] hover:border-gray-300'
                          }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#1c1917]">{printer.name}</span>
                            <span className="rounded-full bg-white border border-[#e7e5e4] px-2 py-0.5 text-[9px] font-bold uppercase text-[#57534e]">
                              {printer.transport}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#57534e] mt-0.5">{printer.detail}</p>
                        </div>

                        {selected && (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FF5200] text-white">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-3xl bg-white border border-[#e7e5e4] p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e7e5e4] pb-4">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#1c1917]">Scanner Devices</h2>
                    {(config.selectedScannerId?.startsWith('serial-scan:') || config.scannerUsbVendorId !== null) && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          serialScannerStatus === 'connected'
                            ? 'bg-green-50 border-green-200 text-[#269B62]'
                            : 'bg-red-50 border-red-200 text-[#D94A43]'
                        }`}
                      >
                        {serialScannerStatus === 'connected' ? 'Connected' : 'Disconnected'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePairHidScanner}
                      className="inline-flex items-center gap-1 rounded-full border border-[#e7e5e4] bg-[#fafaf9] hover:border-[#FF5200] px-2.5 py-1.5 text-[11px] font-bold text-[#1c1917] hover:text-[#FF5200] transition"
                    >
                      <Usb className="h-3 w-3" />
                      <span>USB</span>
                    </button>
                    {serialScannerStatus === 'connected' ? (
                      <button
                        type="button"
                        onClick={handleDisconnectSerialScanner}
                        className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-1.5 text-[11px] font-bold text-[#D94A43] transition"
                      >
                        <span>Disconnect</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleConnectSerialScanner}
                        className="inline-flex items-center gap-1 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-3 py-1.5 text-[11px] font-bold text-white shadow-xs transition"
                      >
                        <QrCode className="h-3 w-3" />
                        <span>Connect QR Scanner</span>
                      </button>
                    )}
                  </div>
                </div>

                {!serialSupported && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] font-semibold text-amber-800">
                    Web Serial API (`navigator.serial`) is not supported in this browser/WebView. Open this console in desktop Chrome or Edge over HTTPS / localhost to lock a USB-COM scanner.
                  </div>
                )}

                {scanners.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-4 text-center space-y-1.5">
                    <Keyboard className="h-6 w-6 text-[#78716c] mx-auto" />
                    <p className="text-xs font-semibold text-[#57534e]">
                      No USB/HID or Serial COM scanner yet.
                    </p>
                    <p className="text-[11px] text-[#78716c]">
                      Click &quot;Connect QR Scanner&quot; above to lock your USB-COM scanner exclusively to this terminal.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {scanners.map((sc) => {
                      const isSelected = config.selectedScannerId === sc.id;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={async () => {
                            if (isSelected) {
                              await handleDisconnectSerialScanner();
                              const next: PrinterSettingsConfig = {
                                ...config,
                                selectedScannerId: null,
                                selectedScannerName: null,
                                scannerUsbVendorId: null,
                                scannerUsbProductId: null,
                              };
                              setConfig(next);
                              savePrinterSettings(next);
                            } else {
                              let usbVendorId: number | null = null;
                              let usbProductId: number | null = null;
                              if (sc.transport === 'serial' && isWebSerialSupported()) {
                                try {
                                  const ports: any[] = await (navigator as any).serial.getPorts();
                                  const idx = Number(sc.id.replace('serial-scan:', ''));
                                  if (Number.isInteger(idx) && ports[idx]) {
                                    const ids = extractSerialPortUsbIds(ports[idx]);
                                    usbVendorId = ids.usbVendorId;
                                    usbProductId = ids.usbProductId;
                                  }
                                } catch {}
                              }
                              const next: PrinterSettingsConfig = {
                                ...config,
                                selectedScannerId: sc.id,
                                selectedScannerName: sc.name,
                                scannerUsbVendorId: usbVendorId,
                                scannerUsbProductId: usbProductId,
                                scannerAutoConnect: true,
                              };
                              setConfig(next);
                              savePrinterSettings(next);
                              setSerialReconnectKey((k) => k + 1);
                            }
                          }}
                          className={`w-full rounded-2xl border p-3 flex items-center justify-between text-xs text-left transition ${
                            isSelected
                              ? 'bg-[#fff1ea] border-[#FF5200] shadow-xs'
                              : 'border-emerald-200 bg-emerald-50/60 hover:border-[#FF5200]/60'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            {sc.transport === 'camera' ? (
                              <Camera className="h-4 w-4 text-[#269B62]" />
                            ) : (
                              <QrCode className="h-4 w-4 text-[#269B62]" />
                            )}
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-[#1c1917]">{sc.name}</span>
                                <span className="rounded-full bg-white border border-[#e7e5e4] px-2 py-0.5 text-[9px] font-bold uppercase text-[#57534e]">
                                  {sc.transport}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#57534e]">{sc.detail}</div>
                            </div>
                          </div>
                          {isSelected ? (
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FF5200] text-white">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <span className="rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-[#269B62]">
                              Detected
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {serialScannerError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-[#D94A43]">
                    {serialScannerError}
                  </div>
                )}

                <div className="pt-2">
                  <label className="block text-[11px] font-bold text-[#57534e] uppercase tracking-wider mb-1.5">
                    Scanner Check
                  </label>
                  <input
                    type="text"
                    value={scannerTestValue}
                    onChange={(e) => setScannerTestValue(e.target.value)}
                    placeholder="Scan any QR/barcode on your COM scanner (works even when unfocused/minimized)..."
                    className="w-full rounded-xl border border-[#e7e5e4] bg-[#fafaf9] px-3.5 py-2.5 font-mono text-xs text-[#1c1917] focus:bg-white focus:border-[#FF5200] focus:outline-none"
                  />
                  {hidBurstInfo && (
                    <p className="mt-1.5 text-[11px] font-bold text-[#269B62]">{hidBurstInfo}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-3xl bg-white border border-[#e7e5e4] p-6 shadow-xs space-y-5">
                <h2 className="text-sm font-bold text-[#1c1917] border-b border-[#e7e5e4] pb-3">
                  Print Settings
                </h2>

                <div className="rounded-2xl bg-[#fff1ea] border border-[#FF5200]/30 p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-[#1c1917] block">Print Paper Width</span>
                    <span className="text-[11px] text-[#57534e]">Standard 80mm thermal roll</span>
                  </div>
                  <span className="font-mono font-black text-sm text-[#FF5200]">
                    80mm
                  </span>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                    Print Dispatch Method
                  </span>
                  <div className="relative grid grid-cols-3 items-center w-full h-10 rounded-full bg-[#F4F4F5] p-1 border border-[#e7e5e4]">
                    <span
                      className={`absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full transition-transform duration-300 shadow-xs bg-[#FF5200] ${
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
                          config.printDispatchMode === opt.value ? 'text-white' : 'text-[#57534e]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                    Auto-Print After Scan
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, autoPrint: !prev.autoPrint }))}
                    className="relative grid grid-cols-2 items-center w-full h-10 rounded-full bg-[#F4F4F5] p-1 border border-[#e7e5e4] cursor-pointer transition-colors"
                  >
                    <span
                      className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${config.autoPrint
                        ? 'translate-x-0 bg-[#269B62]'
                        : 'translate-x-full bg-stone-500'
                        }`}
                    />
                    <span className={`relative z-10 text-center text-xs font-bold ${config.autoPrint ? 'text-white' : 'text-[#57534e]'}`}>
                      Enabled
                    </span>
                    <span className={`relative z-10 text-center text-xs font-bold ${!config.autoPrint ? 'text-white' : 'text-[#57534e]'}`}>
                      Manual Only
                    </span>
                  </button>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                    Scanner Auto-Focus Lock
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, autoFocusScanner: !prev.autoFocusScanner }))}
                    className="relative grid grid-cols-2 items-center w-full h-10 rounded-full bg-[#F4F4F5] p-1 border border-[#e7e5e4] cursor-pointer transition-colors"
                  >
                    <span
                      className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${config.autoFocusScanner
                        ? 'translate-x-0 bg-[#FF5200]'
                        : 'translate-x-full bg-stone-500'
                        }`}
                    />
                    <span className={`relative z-10 text-center text-xs font-bold ${config.autoFocusScanner ? 'text-white' : 'text-[#57534e]'}`}>
                      Locked
                    </span>
                    <span className={`relative z-10 text-center text-xs font-bold ${!config.autoFocusScanner ? 'text-white' : 'text-[#57534e]'}`}>
                      Unlocked
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                      Copies Per Print
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {([1, 2] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setConfig((prev) => ({ ...prev, copies: cnt }))}
                          className={`rounded-full py-2 text-xs font-bold border transition ${config.copies === cnt
                            ? 'bg-[#fff1ea] border-[#FF5200] text-[#FF5200]'
                            : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e]'
                            }`}
                        >
                          {cnt}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                      Roll Margin
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {[0, 2].map((margin) => (
                        <button
                          key={margin}
                          type="button"
                          onClick={() => setConfig((prev) => ({ ...prev, printMarginMm: margin }))}
                          className={`rounded-full py-2 text-xs font-bold border transition ${config.printMarginMm === margin
                            ? 'bg-[#fff1ea] border-[#FF5200] text-[#FF5200]'
                            : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e]'
                            }`}
                        >
                          {margin}mm
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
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
                            ? 'bg-[#fff1ea] border-[#FF5200] text-[#FF5200]'
                            : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e]'
                        }`}
                      >
                        {baud}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                    Print Format Engine (B&amp;W Thermal)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, printMode: 'image' }))}
                      className={`rounded-full py-2 px-2 text-xs font-bold border transition ${config.printMode !== 'text'
                        ? 'bg-[#fff1ea] border-[#FF5200] text-[#FF5200]'
                        : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e]'
                        }`}
                    >
                      Exact Preview Image
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, printMode: 'text' }))}
                      className={`rounded-full py-2 px-2 text-xs font-bold border transition ${config.printMode === 'text'
                        ? 'bg-[#fff1ea] border-[#FF5200] text-[#FF5200]'
                        : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e]'
                        }`}
                    >
                      Text-Only Driver
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1c1917] mb-1.5" htmlFor="footerNotice">
                    Receipt Footer Message
                  </label>
                  <input
                    id="footerNotice"
                    type="text"
                    value={config.footerNotice}
                    onChange={(e) => setConfig((prev) => ({ ...prev, footerNotice: e.target.value }))}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  />
                </div>

                <div className="pt-3 border-t border-[#e7e5e4] flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleSave}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] py-2.5 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 transition active:scale-95"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Save Settings</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintTestSlip}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fafaf9] py-2.5 text-xs font-bold text-[#1c1917] transition"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#FF5200]" />
                    <span>Print 80mm Test Slip</span>
                  </button>

                  {testPrintError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-[#D94A43]">
                      {testPrintError}
                    </div>
                  )}
                </div>
              </div>

              {(config.selectedScannerId?.startsWith('serial-scan:') || config.scannerUsbVendorId !== null) && (
                <div className="rounded-3xl bg-white border border-[#e7e5e4] p-6 shadow-xs space-y-5">
                  <div className="flex items-center justify-between gap-2 border-b border-[#e7e5e4] pb-3">
                    <h2 className="text-sm font-bold text-[#1c1917]">Scanner Settings (COM)</h2>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                        serialScannerStatus === 'connected'
                          ? 'bg-green-50 border-green-200 text-[#269B62]'
                          : 'bg-red-50 border-red-200 text-[#D94A43]'
                      }`}
                    >
                      {serialScannerStatus === 'connected' ? 'Connected' : 'Disconnected'}
                    </span>
                  </div>

                  <div className="rounded-2xl bg-[#fff1ea] border border-[#FF5200]/30 p-3.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-[#1c1917] block truncate">
                        {config.selectedScannerName || 'Serial QR Scanner'}
                      </span>
                      <span className="text-[11px] text-[#57534e]">
                        8N1 • Web Serial exclusive lock
                      </span>
                    </div>
                    <span className="font-mono font-black text-xs text-[#FF5200] flex-shrink-0">
                      {config.scannerBaudRate} baud
                    </span>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                      Scanner COM Baud Rate
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {([9600, 38400, 115200] as const).map((baud) => (
                        <button
                          key={baud}
                          type="button"
                          onClick={() => {
                            const next = { ...config, scannerBaudRate: baud };
                            setConfig(next);
                            savePrinterSettings(next);
                            setSerialReconnectKey((k) => k + 1);
                          }}
                          className={`rounded-full py-2 text-xs font-bold border transition ${
                            config.scannerBaudRate === baud
                              ? 'bg-[#fff1ea] border-[#FF5200] text-[#FF5200]'
                              : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e]'
                          }`}
                        >
                          {baud}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                      Auto-Reconnect on Startup
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...config, scannerAutoConnect: !config.scannerAutoConnect };
                        setConfig(next);
                        savePrinterSettings(next);
                        if (next.scannerAutoConnect) {
                          setSerialReconnectKey((k) => k + 1);
                        }
                      }}
                      className="relative grid grid-cols-2 items-center w-full h-10 rounded-full bg-[#F4F4F5] p-1 border border-[#e7e5e4] cursor-pointer transition-colors"
                    >
                      <span
                        className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${
                          config.scannerAutoConnect
                            ? 'translate-x-0 bg-[#269B62]'
                            : 'translate-x-full bg-stone-500'
                        }`}
                      />
                      <span className={`relative z-10 text-center text-xs font-bold ${config.scannerAutoConnect ? 'text-white' : 'text-[#57534e]'}`}>
                        Enabled
                      </span>
                      <span className={`relative z-10 text-center text-xs font-bold ${!config.scannerAutoConnect ? 'text-white' : 'text-[#57534e]'}`}>
                        Manual
                      </span>
                    </button>
                  </div>

                  <div className="pt-3 border-t border-[#e7e5e4] flex flex-col gap-2">
                    {serialScannerStatus === 'connected' ? (
                      <button
                        type="button"
                        onClick={handleDisconnectSerialScanner}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 py-2.5 text-xs font-bold text-[#D94A43] transition"
                      >
                        <span>Disconnect COM Scanner</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleConnectSerialScanner}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] py-2.5 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 transition active:scale-95"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>Connect QR Scanner</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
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
