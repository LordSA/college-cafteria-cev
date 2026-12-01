export type PrintDispatchMode = 'auto' | 'direct_hardware' | 'system_spooler';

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
  printDispatchMode: PrintDispatchMode;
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
  footerNotice: 'Thank you for dining at College Cafeteria!',
  printMode: 'image',
  printDispatchMode: 'auto',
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
    return {
      ...DEFAULT_PRINTER_SETTINGS,
      ...parsed,
      paperWidthMm: 80,
      printMarginMm: typeof parsed.printMarginMm === 'number' ? parsed.printMarginMm : 0,
      printDispatchMode: dispatchMode,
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
