export type PrintDispatchMode = 'auto' | 'direct_hardware' | 'system_spooler';
export type SerialBaudRate = 9600 | 38400 | 115200;

export interface PrinterSettingsConfig {
  selectedPrinterId: string;
  selectedPrinterName: string;
  paperWidthMm: number;
  printMarginMm: number;
  autoPrint: boolean;
  copies: 1 | 2;
  autoFocusScanner: boolean;
  detectedScannerName: string | null;
  selectedScannerId: string | null;
  selectedScannerName: string | null;
  scannerBaudRate: SerialBaudRate;
  scannerAutoConnect: boolean;
  scannerUsbVendorId: number | null;
  scannerUsbProductId: number | null;
  footerNotice: string;
  printMode: 'image' | 'text';
  printDispatchMode: PrintDispatchMode;
  serialBaudRate: SerialBaudRate;
}

export const PRINTER_SETTINGS_STORAGE_KEY = 'cafteria_printer_terminal_settings_v2';

export const DEFAULT_PRINTER_SETTINGS: PrinterSettingsConfig = {
  selectedPrinterId: 'default-system',
  selectedPrinterName: 'Default System Thermal Printer (80mm)',
  paperWidthMm: 80,
  printMarginMm: 0,
  autoPrint: true,
  copies: 1,
  autoFocusScanner: true,
  detectedScannerName: null,
  selectedScannerId: null,
  selectedScannerName: null,
  scannerBaudRate: 9600,
  scannerAutoConnect: true,
  scannerUsbVendorId: null,
  scannerUsbProductId: null,
  footerNotice: 'Thank you for dining at College Cafeteria!',
  printMode: 'image',
  printDispatchMode: 'auto',
  serialBaudRate: 115200,
};

export function loadPrinterSettings(): PrinterSettingsConfig {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(PRINTER_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRINTER_SETTINGS };
    const parsed = JSON.parse(raw);
    const dispatchMode: PrintDispatchMode =
      parsed.printDispatchMode === 'direct_hardware' ||
      parsed.printDispatchMode === 'system_spooler' ||
      parsed.printDispatchMode === 'auto'
        ? parsed.printDispatchMode
        : 'auto';
    const serialBaudRate: SerialBaudRate =
      parsed.serialBaudRate === 9600 ||
      parsed.serialBaudRate === 38400 ||
      parsed.serialBaudRate === 115200
        ? parsed.serialBaudRate
        : 115200;
    const scannerBaudRate: SerialBaudRate =
      parsed.scannerBaudRate === 9600 ||
      parsed.scannerBaudRate === 38400 ||
      parsed.scannerBaudRate === 115200
        ? parsed.scannerBaudRate
        : 9600;
    return {
      ...DEFAULT_PRINTER_SETTINGS,
      ...parsed,
      paperWidthMm: 80,
      printMarginMm: typeof parsed.printMarginMm === 'number' ? parsed.printMarginMm : 0,
      printDispatchMode: dispatchMode,
      serialBaudRate,
      scannerBaudRate,
      selectedScannerId: typeof parsed.selectedScannerId === 'string' ? parsed.selectedScannerId : null,
      selectedScannerName: typeof parsed.selectedScannerName === 'string' ? parsed.selectedScannerName : null,
      scannerAutoConnect: parsed.scannerAutoConnect !== undefined ? Boolean(parsed.scannerAutoConnect) : true,
      scannerUsbVendorId: typeof parsed.scannerUsbVendorId === 'number' ? parsed.scannerUsbVendorId : null,
      scannerUsbProductId: typeof parsed.scannerUsbProductId === 'number' ? parsed.scannerUsbProductId : null,
    };
  } catch {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
}

export function savePrinterSettings(settings: PrinterSettingsConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PRINTER_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        ...settings,
        paperWidthMm: 80,
      })
    );
  } catch {}
}
