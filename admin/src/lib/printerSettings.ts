export interface PrinterSettingsConfig {
  selectedPrinterId: string;
  selectedPrinterName: string;
  paperWidthMm: number;
  printMarginMm: number;
  autoPrint: boolean;
  copies: 1 | 2;
  autoFocusScanner: boolean;
  detectedScannerName: string | null;
  footerNotice: string;
  printMode: 'image' | 'text';
}

export const PRINTER_SETTINGS_KEY = 'cafteria_printer_settings';

export const DEFAULT_PRINTER_SETTINGS: PrinterSettingsConfig = {
  selectedPrinterId: 'system-default',
  selectedPrinterName: 'System Print Driver (3-inch / 76.2mm)',
  paperWidthMm: 76.2,
  printMarginMm: 2,
  autoPrint: true,
  copies: 1,
  autoFocusScanner: true,
  detectedScannerName: null,
  footerNotice: 'Thank you for dining at College Cafeteria!',
  printMode: 'image',
};

export function loadPrinterSettings(): PrinterSettingsConfig {
  if (typeof window === 'undefined') return DEFAULT_PRINTER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(PRINTER_SETTINGS_KEY);
    if (!raw) return DEFAULT_PRINTER_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PRINTER_SETTINGS,
      ...parsed,
      paperWidthMm: 76.2,
    };
  } catch {
    return DEFAULT_PRINTER_SETTINGS;
  }
}

export function savePrinterSettings(settings: PrinterSettingsConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PRINTER_SETTINGS_KEY,
      JSON.stringify({
        ...settings,
        paperWidthMm: 76.2,
      })
    );
  } catch {}
}
