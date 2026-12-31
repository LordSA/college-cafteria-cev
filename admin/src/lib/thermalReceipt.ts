import { loadPrinterSettings, type PrintDispatchMode } from './printerSettings';
import { extractSerialPortUsbIds, parseSerialPortIndex } from './serialScanner';

export interface ThermalReceiptItemInput {
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ThermalReceiptRenderInput {
  orderNumber: string;
  customerName: string;
  dateLabel?: string;
  timeLabel: string;
  items: ThermalReceiptItemInput[];
  subtotal?: number;
  total: number;
  paymentMethod: string;
  isPaid: boolean;
  orderStage: string;
  footerNotice: string;
  logoSrc?: string;
}

export interface ThermalRenderResult {
  dataUrl: string;
  canvas: HTMLCanvasElement;
  heightMm: number;
}

export interface PairedDirectPrinter {
  id: string;
  name: string;
  transport: 'usb' | 'serial';
  detail: string;
}

export interface DirectPrintResult {
  ok: boolean;
  error?: string;
  usbDriverLocked?: boolean;
}

const RENDER_SCALE = 2;
const OUTPUT_DOTS_WIDTH = 576;
const CANVAS_WIDTH = OUTPUT_DOTS_WIDTH * RENDER_SCALE;

let cachedLogoDataUrl: string | null = null;
let logoLoadPromise: Promise<string | null> | null = null;

export async function getPreloadedLogoDataUrl(logoPath = '/logo/logo_bl.svg'): Promise<string | null> {
  if (cachedLogoDataUrl && logoPath === '/logo/logo_bl.svg') return cachedLogoDataUrl;
  if (logoLoadPromise && logoPath === '/logo/logo_bl.svg') return logoLoadPromise;

  const task = (async () => {
    try {
      const res = await fetch(logoPath, { cache: 'force-cache' });
      if (!res.ok) return null;
      const svgText = await res.text();
      if (!svgText || !svgText.includes('<svg')) return null;

      const bytes = new TextEncoder().encode(svgText);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i] ?? 0);
      }
      const base64 = btoa(binary);
      const svgDataUrl = `data:image/svg+xml;base64,${base64}`;

      const img = new Image();
      img.src = svgDataUrl;
      await img.decode();

      const rasterCanvas = document.createElement('canvas');
      const targetSize = 240;
      rasterCanvas.width = targetSize;
      rasterCanvas.height = targetSize;
      const rCtx = rasterCanvas.getContext('2d');
      if (rCtx) {
        rCtx.fillStyle = '#FFFFFF';
        rCtx.fillRect(0, 0, targetSize, targetSize);
        rCtx.drawImage(img, 0, 0, targetSize, targetSize);
        const imgData = rCtx.getImageData(0, 0, targetSize, targetSize);
        const data = imgData.data;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i] ?? 255;
          const g = data[i + 1] ?? 255;
          const b = data[i + 2] ?? 255;
          const a = data[i + 3] ?? 255;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum < 200 && a > 64) {
            data[i] = 0;
            data[i + 1] = 0;
            data[i + 2] = 0;
            data[i + 3] = 255;
          } else {
            data[i] = 255;
            data[i + 1] = 255;
            data[i + 2] = 255;
            data[i + 3] = 255;
          }
        }
        rCtx.putImageData(imgData, 0, 0);
        const pngDataUrl = rasterCanvas.toDataURL('image/png');
        if (logoPath === '/logo/logo_bl.svg') {
          cachedLogoDataUrl = pngDataUrl;
        }
        return pngDataUrl;
      }

      if (logoPath === '/logo/logo_bl.svg') {
        cachedLogoDataUrl = svgDataUrl;
      }
      return svgDataUrl;
    } catch {
      return null;
    }
  })();

  if (logoPath === '/logo/logo_bl.svg') {
    logoLoadPromise = task;
  }
  return task;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0] ?? '';

  for (let i = 1; i < words.length; i++) {
    const nextWord = words[i] ?? '';
    const candidate = `${current} ${nextWord}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = nextWord;
    }
  }
  lines.push(current);
  return lines;
}

function drawDashedLine(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number) {
  ctx.save();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function snapCanvasToPureMonochrome(canvas: HTMLCanvasElement, width: number, height: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] ?? 255;
    const g = d[i + 1] ?? 255;
    const b = d[i + 2] ?? 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const v = lum < 175 ? 0 : 255;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
}

const RECEIPT_MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';

function drawTrackedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  letterGap: number,
  extraBoldStrokeWidth = 0
) {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth = widths.reduce((sum, w) => sum + w, 0) + letterGap * (chars.length - 1);
  let cursorX = centerX - totalWidth / 2;
  ctx.save();
  ctx.textAlign = 'left';
  chars.forEach((ch, idx) => {
    if (extraBoldStrokeWidth > 0) {
      ctx.lineWidth = extraBoldStrokeWidth;
      ctx.strokeStyle = '#000000';
      ctx.strokeText(ch, cursorX, y);
    }
    ctx.fillText(ch, cursorX, y);
    cursorX += (widths[idx] ?? 0) + letterGap;
  });
  ctx.restore();
}

export async function renderThermalReceiptPng(
  input: ThermalReceiptRenderInput,
  marginMm = 0
): Promise<ThermalRenderResult> {
  const S = RENDER_SCALE;
  const W = CANVAS_WIDTH;
  const sidePad = 20 * S + Math.max(0, Math.round(marginMm * 8 * S));
  const contentWidth = W - sidePad * 2;
  const rightX = W - sidePad;

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = `400 ${23 * S}px ${RECEIPT_MONO_FONT}`;

  const prewrappedItems = input.items.map((item) => {
    const wrappedName = wrapTextLines(mCtx, item.name, contentWidth - 285 * S);
    return {
      item,
      nameLines: wrappedName.length > 0 ? wrappedName : [item.name],
    };
  });

  mCtx.font = `400 ${22 * S}px ${RECEIPT_MONO_FONT}`;
  const footerLines = wrapTextLines(
    mCtx,
    input.footerNotice || 'Thank you for dining at College Cafeteria!',
    contentWidth
  );

  const logoSrc = await getPreloadedLogoDataUrl(input.logoSrc || '/logo/logo_bl.svg');
  const logoImg = logoSrc ? await loadImageElement(logoSrc) : null;

  let estimatedHeight = 20 * S;
  estimatedHeight += logoImg ? 78 * S : 10 * S;
  estimatedHeight += 80 * S;
  estimatedHeight += 147 * S;
  estimatedHeight += 42 * S;
  for (const row of prewrappedItems) {
    estimatedHeight += Math.max(1, row.nameLines.length) * 28 * S + 8 * S;
  }
  estimatedHeight += 105 * S;
  estimatedHeight += Math.max(1, footerLines.length) * 28 * S;
  estimatedHeight += 48 * S;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = estimatedHeight;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, estimatedHeight);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  let y = 18 * S;

  if (logoImg) {
    const logoSize = 68 * S;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(logoImg, (W - logoSize) / 2, y, logoSize, logoSize);
    y += logoSize + 10 * S;
  }

  ctx.font = `700 ${26 * S}px ${RECEIPT_MONO_FONT}`;
  drawTrackedCenteredText(ctx, 'CAFETERIA CEV', W / 2, y, 2.5 * S);
  y += 34 * S;

  ctx.textAlign = 'center';
  ctx.font = `500 ${23 * S}px ${RECEIPT_MONO_FONT}`;
  ctx.fillText('RECEIPT', W / 2, y);
  y += 30 * S;

  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  const drawKv = (label: string, value: string) => {
    ctx.textAlign = 'left';
    ctx.font = `400 ${23 * S}px ${RECEIPT_MONO_FONT}`;
    ctx.fillText(label, sidePad, y);
    ctx.textAlign = 'right';
    ctx.font = `400 ${23 * S}px ${RECEIPT_MONO_FONT}`;
    ctx.fillText(value, rightX, y);
    y += 29 * S;
  };

  const receiptDateLabel =
    input.dateLabel ||
    new Date().toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  drawKv('Order #:', input.orderNumber);
  drawKv('Customer:', input.customerName.slice(0, 24));
  drawKv('Date:', receiptDateLabel);
  drawKv('Time:', input.timeLabel);

  y += 6 * S;
  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  ctx.textAlign = 'left';
  ctx.font = `600 ${22 * S}px ${RECEIPT_MONO_FONT}`;
  ctx.fillText('ITEM', sidePad, y);
  ctx.textAlign = 'right';
  ctx.fillText('QTY x RATE', rightX - 152 * S, y);
  ctx.fillText('TOTAL', rightX, y);
  y += 29 * S;

  for (const row of prewrappedItems) {
    const { item, nameLines } = row;
    ctx.textAlign = 'left';
    ctx.font = `400 ${23 * S}px ${RECEIPT_MONO_FONT}`;
    nameLines.forEach((line, idx) => {
      ctx.fillText(line, sidePad, y + idx * 28 * S);
    });

    ctx.textAlign = 'right';
    ctx.font = `400 ${23 * S}px ${RECEIPT_MONO_FONT}`;
    ctx.fillText(`${item.quantity} x ₹${(item.unitPrice / 100).toFixed(0)}`, rightX - 152 * S, y);
    ctx.font = `400 ${23 * S}px ${RECEIPT_MONO_FONT}`;
    ctx.fillText(`₹${(item.lineTotal / 100).toFixed(2)}`, rightX, y);

    y += Math.max(1, nameLines.length) * 28 * S + 8 * S;
  }

  y += 6 * S;
  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  ctx.textAlign = 'left';
  ctx.font = `600 ${24 * S}px ${RECEIPT_MONO_FONT}`;
  ctx.fillText(input.isPaid ? 'TOTAL PAID:' : 'TOTAL (PAY LATER):', sidePad, y);
  ctx.textAlign = 'right';
  ctx.fillText(`₹${(input.total / 100).toFixed(2)}`, rightX, y);
  y += 31 * S;

  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  ctx.textAlign = 'center';
  ctx.font = `400 ${22 * S}px ${RECEIPT_MONO_FONT}`;
  footerLines.forEach((line) => {
    ctx.fillText(line, W / 2, y);
    y += 28 * S;
  });

  const finalHeight = Math.max(180 * S, y + 16 * S);
  const trimmedCanvas = document.createElement('canvas');
  trimmedCanvas.width = W;
  trimmedCanvas.height = finalHeight;
  const tCtx = trimmedCanvas.getContext('2d')!;
  tCtx.fillStyle = '#FFFFFF';
  tCtx.fillRect(0, 0, W, finalHeight);
  tCtx.drawImage(canvas, 0, 0);

  snapCanvasToPureMonochrome(trimmedCanvas, W, finalHeight);

  const heightMm = Math.max(80, Math.ceil((finalHeight / W) * 74 + marginMm * 2 + 12));

  return {
    dataUrl: trimmedCanvas.toDataURL('image/png'),
    canvas: trimmedCanvas,
    heightMm,
  };
}

function wrapChars(text: string, maxCols: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const out: string[] = [];
  let line = words[0] ?? '';

  for (let i = 1; i < words.length; i++) {
    const word = words[i] ?? '';
    if (line.length + 1 + word.length <= maxCols) {
      line = `${line} ${word}`;
    } else {
      out.push(line);
      line = word;
    }
  }
  out.push(line);
  return out;
}

export function buildThermalPlainTextLines(input: ThermalReceiptRenderInput): string {
  const LINE_WIDTH = 42;
  const divider = '-'.repeat(LINE_WIDTH);
  const centerLine = (text: string) => {
    const t = text.trim();
    if (t.length >= LINE_WIDTH) return t.slice(0, LINE_WIDTH);
    const left = Math.floor((LINE_WIDTH - t.length) / 2);
    return `${' '.repeat(left)}${t}`;
  };
  const kvLine = (label: string, value: string) => {
    const l = label.trim();
    const v = value.trim();
    const maxL = Math.max(1, LINE_WIDTH - v.length - 1);
    const clippedL = l.slice(0, maxL);
    const spaces = Math.max(1, LINE_WIDTH - clippedL.length - v.length);
    return `${clippedL}${' '.repeat(spaces)}${v}`;
  };

  const receiptDateLabel =
    input.dateLabel ||
    new Date().toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  const lines: string[] = [
    centerLine('CAFETERIA CEV'),
    centerLine('RECEIPT'),
    divider,
    kvLine('Order #:', input.orderNumber),
    kvLine('Customer:', input.customerName.slice(0, 24)),
    kvLine('Date:', receiptDateLabel),
    kvLine('Time:', input.timeLabel),
    divider,
    `${'ITEM'.padEnd(16, ' ')} ${'QTY x RATE'.padStart(11, ' ')} ${'TOTAL'.padStart(12, ' ')}`,
  ];

  input.items.forEach((item) => {
    const wrappedName = wrapChars(item.name, 16);
    const qtyRate = `${item.quantity} x Rs.${(item.unitPrice / 100).toFixed(0)}`;
    const tot = `Rs.${(item.lineTotal / 100).toFixed(2)}`;
    const firstPart = (wrappedName[0] || '').padEnd(16, ' ');
    lines.push(`${firstPart} ${qtyRate.padStart(11, ' ')} ${tot.padStart(12, ' ')}`);
    for (let i = 1; i < wrappedName.length; i++) {
      lines.push(wrappedName[i]!);
    }
  });

  lines.push(divider);
  lines.push(
    kvLine(
      input.isPaid ? 'TOTAL PAID:' : 'TOTAL (PAY LATER):',
      `Rs.${(input.total / 100).toFixed(2)}`
    )
  );
  lines.push(divider);

  const footerText = input.footerNotice || 'Thank you for dining at College Cafeteria!';
  wrapChars(footerText, LINE_WIDTH).forEach((line) => {
    lines.push(centerLine(line));
  });
  lines.push('\n\n\n');

  return lines.join('\n');
}

function downsampleForThermalHead(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  if (sourceCanvas.width === OUTPUT_DOTS_WIDTH) {
    return sourceCanvas;
  }
  const targetHeight = Math.max(1, Math.round((sourceCanvas.height * OUTPUT_DOTS_WIDTH) / sourceCanvas.width));
  const out = document.createElement('canvas');
  out.width = OUTPUT_DOTS_WIDTH;
  out.height = targetHeight;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, OUTPUT_DOTS_WIDTH, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, OUTPUT_DOTS_WIDTH, targetHeight);
    snapCanvasToPureMonochrome(out, OUTPUT_DOTS_WIDTH, targetHeight);
  }
  return out;
}

const RASTER_BAND_ROWS = 24;
const BAND_DELAY_MS = 12;

export async function delayUnthrottledMs(ms: number): Promise<void> {
  if (ms <= 0) return;
  if (typeof document === 'undefined' || !document.hidden) {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
    return;
  }
  if (typeof MessageChannel === 'undefined') {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return;
  }
  const deadline = performance.now() + ms;
  const channel = new MessageChannel();
  try {
    while (performance.now() < deadline) {
      await new Promise<void>((resolve) => {
        channel.port1.onmessage = () => resolve();
        channel.port2.postMessage(undefined);
      });
    }
  } finally {
    channel.port1.close();
    channel.port2.close();
  }
}

async function delayMs(ms: number): Promise<void> {
  await delayUnthrottledMs(ms);
}

let escPosPrintQueue: Promise<unknown> = Promise.resolve();

function enqueueEscPosPrint<T>(task: () => Promise<T>): Promise<T> {
  const next = escPosPrintQueue.then(task, task);
  escPosPrintQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function canvasToEscPosRasterChunks(sourceCanvas: HTMLCanvasElement, copies: number): Uint8Array[] {
  const thermalCanvas = downsampleForThermalHead(sourceCanvas);
  const ctx = thermalCanvas.getContext('2d')!;
  const width = thermalCanvas.width;
  const height = thermalCanvas.height;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  const bytesPerRow = Math.ceil(width / 8);
  const xL = bytesPerRow & 0xff;
  const xH = (bytesPerRow >> 8) & 0xff;

  const chunks: Uint8Array[] = [];
  const initCmd = new Uint8Array([0x1b, 0x40]);
  const cutAndFeed = new Uint8Array([0x1b, 0x64, 0x05, 0x1d, 0x56, 0x42, 0x00]);

  for (let c = 0; c < Math.max(1, copies); c++) {
    chunks.push(initCmd);

    for (let rowStart = 0; rowStart < height; rowStart += RASTER_BAND_ROWS) {
      const bandRows = Math.min(RASTER_BAND_ROWS, height - rowStart);
      const yL = bandRows & 0xff;
      const yH = (bandRows >> 8) & 0xff;
      const header = [0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH];
      const bandPacket = new Uint8Array(header.length + bytesPerRow * bandRows);
      bandPacket.set(header, 0);

      for (let r = 0; r < bandRows; r++) {
        const srcRow = rowStart + r;
        for (let colByte = 0; colByte < bytesPerRow; colByte++) {
          let byteVal = 0;
          for (let bit = 0; bit < 8; bit++) {
            const x = colByte * 8 + bit;
            if (x < width) {
              const idx = (srcRow * width + x) * 4;
              const lum = ((imgData[idx] ?? 255) + (imgData[idx + 1] ?? 255) + (imgData[idx + 2] ?? 255)) / 3;
              if (lum < 165) {
                byteVal |= 1 << (7 - bit);
              }
            }
          }
          bandPacket[header.length + r * bytesPerRow + colByte] = byteVal;
        }
      }

      chunks.push(bandPacket);
    }

    chunks.push(cutAndFeed);
  }

  return chunks;
}

function buildEscPosTextChunks(text: string, copies: number): Uint8Array[] {
  const sanitized = text.replace(/[^\x09\x0a\x0d\x20-\x7e]/g, ' ');
  const textBytes = new TextEncoder().encode(sanitized);
  const initBytes = new Uint8Array([0x1b, 0x40]);
  const cutBytes = new Uint8Array([0x1b, 0x64, 0x05, 0x1d, 0x56, 0x42, 0x00]);
  const chunks: Uint8Array[] = [];

  for (let c = 0; c < Math.max(1, copies); c++) {
    chunks.push(initBytes);
    chunks.push(textBytes);
    chunks.push(cutBytes);
  }
  return chunks;
}

export async function getPairedDirectPrinters(): Promise<PairedDirectPrinter[]> {
  const list: PairedDirectPrinter[] = [];
  if (typeof navigator === 'undefined') return list;

  try {
    const navUsb = (navigator as any).usb;
    if (navUsb && typeof navUsb.getDevices === 'function') {
      const usbDevices: any[] = await navUsb.getDevices();
      usbDevices.forEach((dev, idx) => {
        list.push({
          id: `usb:${dev.vendorId}:${dev.productId}`,
          name: dev.productName || `USB Thermal Printer #${idx + 1}`,
          transport: 'usb',
          detail: `${dev.manufacturerName || 'ESC/POS USB'} (VID:${dev.vendorId})`,
        });
      });
    }
  } catch {}

  try {
    const navSerial = (navigator as any).serial;
    if (navSerial && typeof navSerial.getPorts === 'function') {
      const ports: any[] = await navSerial.getPorts();
      ports.forEach((port, idx) => {
        const info = typeof port.getInfo === 'function' ? port.getInfo() : {};
        list.push({
          id: `serial:${idx}`,
          name: `Serial Thermal Printer #${idx + 1}`,
          transport: 'serial',
          detail: info.usbVendorId ? `COM/Serial Port (VID:${info.usbVendorId})` : 'RS-232 / USB-Serial Bridge',
        });
      });
    }
  } catch {}

  return list;
}

async function sendChunksOverUsb(chunks: Uint8Array[], preferredPrinterId?: string): Promise<DirectPrintResult> {
  let openedDevice: any = null;
  try {
    const navUsb = (navigator as any).usb;
    if (!navUsb || typeof navUsb.getDevices !== 'function') {
      return { ok: false, error: 'WebUSB is unavailable in this browser.' };
    }
    const devices: any[] = await navUsb.getDevices();
    if (!devices || devices.length === 0) {
      return { ok: false, error: 'No WebUSB printer is currently paired.' };
    }

    const target =
      (preferredPrinterId?.startsWith('usb:')
        ? devices.find(
            (d, idx) =>
              `usb:${d.vendorId}:${d.productId}` === preferredPrinterId ||
              `usb:${d.vendorId}:${d.productId}:${d.serialNumber || idx}` === preferredPrinterId
          )
        : null) ||
      devices.find((d) =>
        d.configuration?.interfaces?.some((i: any) =>
          i.alternates?.some((a: any) => a.interfaceClass === 7)
        )
      ) ||
      devices[0];

    if (!target) {
      return { ok: false, error: 'Selected WebUSB printer could not be found.' };
    }

    openedDevice = target;
    await target.open();
    if (!target.configuration) {
      await target.selectConfiguration(1);
    }

    const iface =
      target.configuration?.interfaces?.find((i: any) =>
        i.alternates?.some((a: any) => a.interfaceClass === 7)
      ) || target.configuration?.interfaces?.[0];
    if (!iface) {
      await target.close();
      return { ok: false, error: 'No printable USB interface found on device.' };
    }

    await target.claimInterface(iface.interfaceNumber);
    const outEp = iface.alternates?.[0]?.endpoints?.find(
      (e: any) => e.direction === 'out'
    );
    if (!outEp) {
      await target.close();
      return { ok: false, error: 'No USB OUT bulk endpoint available on device.' };
    }

    const usbPacketSize = 1024;
    for (let b = 0; b < chunks.length; b++) {
      const band = chunks[b]!;
      for (let offset = 0; offset < band.length; offset += usbPacketSize) {
        await target.transferOut(outEp.endpointNumber, band.slice(offset, offset + usbPacketSize));
      }
      if (b < chunks.length - 1) {
        await delayMs(BAND_DELAY_MS);
      }
    }

    await target.close();
    return { ok: true };
  } catch (err: any) {
    try {
      if (openedDevice?.opened) {
        await openedDevice.close();
      }
    } catch {}
    const msg = String(err?.message || err || '');
    const errName = String(err?.name || '');
    const isDriverLock =
      errName === 'SecurityError' ||
      errName === 'NetworkError' ||
      errName === 'NotAllowedError' ||
      /access denied|unable to claim|claim|exclusive|protected interface|in use/i.test(msg);

    if (isDriverLock) {
      return {
        ok: false,
        usbDriverLocked: true,
        error:
          'Windows spooler driver (USBPRINT.SYS) is locking this USB printer from WebUSB. Switch Dispatch Method to Spool (System Spooler) or bind a WinUSB driver (e.g., via Zadig) for Direct WebUSB.',
      };
    }
    return {
      ok: false,
      error: msg ? `WebUSB print failed: ${msg}` : 'WebUSB print transfer failed.',
    };
  }
}

async function sendChunksOverSerial(
  chunks: Uint8Array[],
  preferredPrinterId?: string,
  baudRate = 115200
): Promise<DirectPrintResult> {
  try {
    const navSerial = (navigator as any).serial;
    if (!navSerial || typeof navSerial.getPorts !== 'function') {
      return { ok: false, error: 'Web Serial is unavailable in this browser.' };
    }
    const ports: any[] = await navSerial.getPorts();
    if (!ports || ports.length === 0) {
      return { ok: false, error: 'No Serial/COM printer port is currently paired.' };
    }

    const savedSettings = loadPrinterSettings();
    const scannerPortIndex = parseSerialPortIndex(savedSettings.selectedScannerId, 'serial-scan:');
    const isPortAssignedToScanner = (port: any, idx: number) => {
      if (scannerPortIndex !== null && idx === scannerPortIndex) return true;
      if (savedSettings.scannerUsbVendorId !== null) {
        const ids = extractSerialPortUsbIds(port);
        if (
          ids.usbVendorId === savedSettings.scannerUsbVendorId &&
          (savedSettings.scannerUsbProductId === null || ids.usbProductId === savedSettings.scannerUsbProductId)
        ) {
          return true;
        }
      }
      return false;
    };
    let targetPort =
      ports.find((port, idx) => !isPortAssignedToScanner(port, idx)) ||
      (preferredPrinterId?.startsWith('serial:') ? ports[0] : null);
    if (preferredPrinterId?.startsWith('serial:')) {
      const matched = ports.find((port, idx) => {
        const info = typeof port.getInfo === 'function' ? port.getInfo() : {};
        return (
          `serial:${idx}` === preferredPrinterId ||
          `serial:${info.usbVendorId || 0}:${info.usbProductId || 0}:${idx}` === preferredPrinterId
        );
      });
      if (matched) targetPort = matched;
    }
    if (!targetPort) {
      return { ok: false, error: 'No separate Serial/COM printer port available (configured COM port is assigned to scanner).' };
    }

    if (!targetPort.readable && !targetPort.writable) {
      await targetPort.open({ baudRate });
    }
    const writer = targetPort.writable?.getWriter();
    if (!writer) {
      return { ok: false, error: 'Unable to open writable stream on Serial COM port.' };
    }

    try {
      for (let b = 0; b < chunks.length; b++) {
        await writer.write(chunks[b]!);
        if (b < chunks.length - 1) {
          await delayMs(BAND_DELAY_MS);
        }
      }
    } finally {
      writer.releaseLock();
    }

    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message ? `Serial COM print failed (${baudRate} baud): ${err.message}` : 'Serial COM print failed.',
    };
  }
}

export async function printCanvasViaEscPosIfPaired(
  canvas: HTMLCanvasElement,
  preferredPrinterId?: string,
  copies = 1,
  serialBaudRate = 115200
): Promise<DirectPrintResult> {
  return enqueueEscPosPrint(async () => {
    const chunks = canvasToEscPosRasterChunks(canvas, copies);

    if (preferredPrinterId?.startsWith('serial:')) {
      return sendChunksOverSerial(chunks, preferredPrinterId, serialBaudRate);
    }

    if (preferredPrinterId?.startsWith('usb:')) {
      return sendChunksOverUsb(chunks, preferredPrinterId);
    }

    const usbResult = await sendChunksOverUsb(chunks, preferredPrinterId);
    if (usbResult.ok) return usbResult;

    const serialResult = await sendChunksOverSerial(chunks, preferredPrinterId, serialBaudRate);
    if (serialResult.ok) return serialResult;

    if (usbResult.usbDriverLocked) {
      return usbResult;
    }

    return {
      ok: false,
      error: usbResult.error || serialResult.error || 'No direct USB/Serial printer available.',
    };
  });
}

export interface TodaySalesSheetRow {
  item_name: string;
  count: number;
  unit_price: number;
  total_rate: number;
}

export interface TodaySalesSheetInput {
  title?: string;
  dateLabel: string;
  generatedAtLabel: string;
  ordersCount: number;
  items: TodaySalesSheetRow[];
  totalIncomePaise: number;
  razorpayFoodPaise?: number;
  walletSpentPaise?: number;
  logoSrc?: string;
}

export async function renderTodaySalesSheetPng(
  input: TodaySalesSheetInput,
  marginMm = 0
): Promise<ThermalRenderResult> {
  const S = RENDER_SCALE;
  const W = CANVAS_WIDTH;
  const sidePad = 20 * S + Math.max(0, Math.round(marginMm * 8 * S));
  const contentWidth = W - sidePad * 2;
  const rightX = W - sidePad;
  const rateX = sidePad + Math.round(contentWidth * 0.77);
  const qtyX = sidePad + Math.round(contentWidth * 0.58);
  const nameMaxWidth = Math.max(120 * S, qtyX - sidePad - 36 * S);

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = `400 ${21 * S}px ${RECEIPT_MONO_FONT}`;

  const periodLines = wrapTextLines(mCtx, input.dateLabel || '', Math.round(contentWidth * 0.72));
  const prewrappedRows = input.items.map((row) => {
    const wrappedName = wrapTextLines(mCtx, row.item_name, nameMaxWidth);
    return {
      row,
      nameLines: wrappedName.length > 0 ? wrappedName : [row.item_name],
    };
  });

  const logoSrc = await getPreloadedLogoDataUrl(input.logoSrc || '/logo/logo_bl.svg');
  const logoImg = logoSrc ? await loadImageElement(logoSrc) : null;

  let estimatedHeight = 20 * S;
  estimatedHeight += logoImg ? 78 * S : 10 * S;
  estimatedHeight += 76 * S;
  estimatedHeight += 76 * S + Math.max(1, periodLines.length) * 28 * S;
  estimatedHeight += 42 * S;
  if (prewrappedRows.length === 0) {
    estimatedHeight += 42 * S;
  } else {
    for (const entry of prewrappedRows) {
      estimatedHeight += Math.max(1, entry.nameLines.length) * 26 * S + 10 * S;
    }
  }
  const showWalletBreakdown =
    input.razorpayFoodPaise !== undefined || input.walletSpentPaise !== undefined;
  estimatedHeight += (showWalletBreakdown ? 148 : 86) * S;
  estimatedHeight += 44 * S;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = estimatedHeight;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, estimatedHeight);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  let y = 18 * S;

  if (logoImg) {
    const logoSize = 68 * S;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(logoImg, (W - logoSize) / 2, y, logoSize, logoSize);
    y += logoSize + 10 * S;
  }

  ctx.font = `700 ${26 * S}px ${RECEIPT_MONO_FONT}`;
  drawTrackedCenteredText(ctx, 'CAFETERIA CEV', W / 2, y, 2.5 * S);
  y += 34 * S;

  ctx.textAlign = 'center';
  ctx.font = `600 ${21 * S}px ${RECEIPT_MONO_FONT}`;
  ctx.fillText((input.title || "TODAY'S SALES SHEET").toUpperCase(), W / 2, y);
  y += 30 * S;

  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  const drawKv = (label: string, value: string) => {
    ctx.textAlign = 'left';
    ctx.font = `400 ${21 * S}px ${RECEIPT_MONO_FONT}`;
    ctx.fillText(label, sidePad, y);
    ctx.textAlign = 'right';
    ctx.font = `400 ${21 * S}px ${RECEIPT_MONO_FONT}`;
    ctx.fillText(value, rightX, y);
    y += 28 * S;
  };

  if (periodLines.length <= 1) {
    drawKv('Period:', periodLines[0] || input.dateLabel);
  } else {
    ctx.textAlign = 'left';
    ctx.font = `400 ${21 * S}px ${RECEIPT_MONO_FONT}`;
    ctx.fillText('Period:', sidePad, y);
    periodLines.forEach((line) => {
      ctx.textAlign = 'right';
      ctx.fillText(line, rightX, y);
      y += 26 * S;
    });
  }
  drawKv('Printed:', input.generatedAtLabel);
  drawKv('Orders:', String(input.ordersCount));

  drawDashedLine(ctx, sidePad, rightX, y + 2 * S);
  y += 14 * S;

  ctx.font = `700 ${20 * S}px ${RECEIPT_MONO_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('Item', sidePad, y);
  ctx.textAlign = 'right';
  ctx.fillText('Qty', qtyX, y);
  ctx.fillText('Rate', rateX, y);
  ctx.fillText('Total', rightX, y);
  y += 28 * S;

  drawDashedLine(ctx, sidePad, rightX, y);
  y += 10 * S;

  ctx.font = `400 ${21 * S}px ${RECEIPT_MONO_FONT}`;
  if (prewrappedRows.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillText('No sold items recorded today', W / 2, y);
    y += 34 * S;
  } else {
    for (const { row, nameLines } of prewrappedRows) {
      ctx.textAlign = 'left';
      ctx.fillText(nameLines[0] ?? '', sidePad, y);
      ctx.textAlign = 'right';
      ctx.fillText(String(row.count), qtyX, y);
      ctx.fillText(`₹${(row.unit_price / 100).toFixed(0)}`, rateX, y);
      ctx.fillText(`₹${(row.total_rate / 100).toFixed(2)}`, rightX, y);
      y += 26 * S;

      for (let i = 1; i < nameLines.length; i++) {
        ctx.textAlign = 'left';
        ctx.fillText(nameLines[i] ?? '', sidePad, y);
        y += 24 * S;
      }
      y += 8 * S;
    }
  }

  drawDashedLine(ctx, sidePad, rightX, y + 4 * S);
  y += 16 * S;

  ctx.textAlign = 'left';
  ctx.font = `700 ${24 * S}px ${RECEIPT_MONO_FONT}`;
  ctx.fillText('TOTAL INCOME', sidePad, y);

  ctx.textAlign = 'right';
  ctx.font = `700 ${25 * S}px ${RECEIPT_MONO_FONT}`;
  ctx.lineWidth = 0.8 * S;
  ctx.strokeStyle = '#000000';
  const incomeText = `₹${(input.totalIncomePaise / 100).toFixed(2)}`;
  ctx.strokeText(incomeText, rightX, y);
  ctx.fillText(incomeText, rightX, y);
  y += 34 * S;

  if (showWalletBreakdown) {
    drawKv('Fund through Razorpay:', `₹${((input.razorpayFoodPaise ?? 0) / 100).toFixed(2)}`);
    drawKv('Wallet Spent:', `₹${((input.walletSpentPaise ?? 0) / 100).toFixed(2)}`);
  }

  y += 4 * S;
  drawDashedLine(ctx, sidePad, rightX, y);

  snapCanvasToPureMonochrome(canvas, W, estimatedHeight);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    canvas,
    heightMm: Math.round((estimatedHeight / W) * 76),
  };
}

export function buildTodaySalesPlainTextLines(input: TodaySalesSheetInput): string {
  const LINE_WIDTH = 42;
  const divider = '-'.repeat(LINE_WIDTH);
  const centerLine = (text: string) => {
    const clean = text.trim();
    if (clean.length >= LINE_WIDTH) return clean.slice(0, LINE_WIDTH);
    const pad = Math.floor((LINE_WIDTH - clean.length) / 2);
    return `${' '.repeat(pad)}${clean}`;
  };
  const kvLine = (left: string, right: string) => {
    const l = left.trim();
    const r = right.trim();
    const gap = Math.max(1, LINE_WIDTH - l.length - r.length);
    return `${l}${' '.repeat(gap)}${r}`;
  };

  const lines: string[] = [
    centerLine('CAFETERIA CEV'),
    centerLine((input.title || "TODAY'S SALES SHEET").toUpperCase()),
    divider,
    kvLine('Period:', input.dateLabel),
    kvLine('Printed:', input.generatedAtLabel),
    kvLine('Orders:', String(input.ordersCount)),
    divider,
    `${'ITEM'.padEnd(16, ' ')} ${'QTY'.padStart(4, ' ')} ${'RATE'.padStart(8, ' ')} ${'TOTAL'.padStart(11, ' ')}`,
    divider,
  ];

  if (input.items.length === 0) {
    lines.push(centerLine('No sold items recorded today'));
  } else {
    for (const item of input.items) {
      const nameChunk = item.item_name.slice(0, 16).padEnd(16, ' ');
      const qtyStr = String(item.count).padStart(4, ' ');
      const rateStr = `Rs.${(item.unit_price / 100).toFixed(0)}`.padStart(8, ' ');
      const totalStr = `Rs.${(item.total_rate / 100).toFixed(2)}`.padStart(11, ' ');
      lines.push(`${nameChunk} ${qtyStr} ${rateStr} ${totalStr}`);
      if (item.item_name.length > 16) {
        lines.push(item.item_name.slice(16, 42));
      }
    }
  }

  lines.push(divider);
  lines.push(kvLine('TOTAL INCOME:', `Rs.${(input.totalIncomePaise / 100).toFixed(2)}`));
  if (input.razorpayFoodPaise !== undefined || input.walletSpentPaise !== undefined) {
    lines.push(kvLine('Fund through Razorpay:', `Rs.${((input.razorpayFoodPaise ?? 0) / 100).toFixed(2)}`));
    lines.push(kvLine('Wallet Spent:', `Rs.${((input.walletSpentPaise ?? 0) / 100).toFixed(2)}`));
  }
  lines.push(divider);
  lines.push('\n\n\n');
  return lines.join('\n');
}

function printPngDataUrlInHidden80mmFrame(dataUrl: string): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '80mm';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    const cleanup = () => {
      setTimeout(() => {
        try {
          iframe.remove();
        } catch {}
        resolve();
      }, 600);
    };

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      win.onafterprint = cleanup;
      setTimeout(() => {
        win.focus();
        win.print();
        setTimeout(cleanup, 1500);
      }, 80);
    };

    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    if (!doc) {
      cleanup();
      return;
    }

    doc.open();
    doc.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: 80mm auto; margin: 0mm; }
  html, body {
    margin: 0;
    padding: 0;
    width: 80mm;
    background: #FFFFFF;
    color: #000000;
  }
  .sheet {
    width: 74mm;
    padding: 2mm 2mm 12mm 2mm;
    background: #FFFFFF;
  }
  img {
    width: 100%;
    height: auto;
    display: block;
    filter: grayscale(100%) contrast(150%);
  }
</style>
</head>
<body>
  <div class="sheet">
    <img src="${dataUrl}" alt="Today's Sales Sheet" />
  </div>
</body>
</html>`);
    doc.close();
  });
}

export async function printTodaySalesSheet(
  input: TodaySalesSheetInput,
  dispatchOverride?: PrintDispatchMode
): Promise<{ method: 'direct' | 'spool' }> {
  const settings = loadPrinterSettings();
  const effectiveDispatch = dispatchOverride || settings.printDispatchMode;
  const { canvas, dataUrl } = await renderTodaySalesSheetPng(input, settings.printMarginMm);
  const copies = Math.max(1, settings.copies || 1);
  const preferredId = settings.selectedPrinterId || undefined;
  const baudRate = settings.serialBaudRate || 115200;

  if (effectiveDispatch !== 'system_spooler') {
    const directRes =
      settings.printMode === 'text'
        ? await printTextViaEscPosIfPaired(buildTodaySalesPlainTextLines(input), preferredId, copies, baudRate)
        : await printCanvasViaEscPosIfPaired(canvas, preferredId, copies, baudRate);

    if (directRes.ok) {
      return { method: 'direct' };
    }

    if (effectiveDispatch === 'direct_hardware') {
      throw new Error(directRes.error || 'No direct USB or Serial/COM receipt printer paired.');
    }
  }

  await printPngDataUrlInHidden80mmFrame(dataUrl);
  return { method: 'spool' };
}

export async function fetchAndPrintTodaySalesSheet(
  apiBaseUrl: string,
  accessToken: string
): Promise<void> {
  const baseUrl = apiBaseUrl.replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/api/v1/admin/reports/today-sales-sheet?t=${Date.now()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success || !json.data) {
    throw new Error(json.error?.message || "Failed to load today's sales sheet");
  }

  await printTodaySalesSheet({
    dateLabel: json.data.date_label,
    generatedAtLabel: json.data.generated_at_label,
    ordersCount: Number(json.data.orders_count || 0),
    items: Array.isArray(json.data.items) ? json.data.items : [],
    totalIncomePaise: Number(json.data.total_income_paise || 0),
    razorpayFoodPaise: Number(json.data.razorpay_food_paise ?? 0),
    walletSpentPaise: Number(json.data.wallet_spent_paise ?? 0),
  });
}

export interface SalesSheetQueryOptions {
  mode: 'day' | 'range';
  date?: string;
  startDate?: string;
  endDate?: string;
}

export async function fetchAndPrintSalesSheet(
  apiBaseUrl: string,
  accessToken: string,
  options: SalesSheetQueryOptions
): Promise<void> {
  const baseUrl = apiBaseUrl.replace(/\/+$/, '');
  const url = new URL(`${baseUrl}/api/v1/admin/reports/sales-sheet`);
  url.searchParams.set('mode', options.mode);
  url.searchParams.set('t', String(Date.now()));
  if (options.mode === 'day' && options.date) {
    url.searchParams.set('date', options.date);
  }
  if (options.mode === 'range') {
    if (options.startDate) url.searchParams.set('start_date', options.startDate);
    if (options.endDate) url.searchParams.set('end_date', options.endDate);
  }

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success || !json.data) {
    throw new Error(json.error?.message || 'Failed to load sales sheet');
  }

  await printTodaySalesSheet({
    title: json.data.title || 'SALES DATASHEET',
    dateLabel: json.data.date_label,
    generatedAtLabel: json.data.generated_at_label,
    ordersCount: Number(json.data.orders_count || 0),
    items: Array.isArray(json.data.items) ? json.data.items : [],
    totalIncomePaise: Number(json.data.total_income_paise || 0),
    razorpayFoodPaise: Number(json.data.razorpay_food_paise ?? 0),
    walletSpentPaise: Number(json.data.wallet_spent_paise ?? 0),
  });
}

export async function printTextViaEscPosIfPaired(
  text: string,
  preferredPrinterId?: string,
  copies = 1,
  serialBaudRate = 115200
): Promise<DirectPrintResult> {
  return enqueueEscPosPrint(async () => {
    const chunks = buildEscPosTextChunks(text, copies);

    if (preferredPrinterId?.startsWith('serial:')) {
      return sendChunksOverSerial(chunks, preferredPrinterId, serialBaudRate);
    }

    if (preferredPrinterId?.startsWith('usb:')) {
      return sendChunksOverUsb(chunks, preferredPrinterId);
    }

    const usbResult = await sendChunksOverUsb(chunks, preferredPrinterId);
    if (usbResult.ok) return usbResult;

    const serialResult = await sendChunksOverSerial(chunks, preferredPrinterId, serialBaudRate);
    if (serialResult.ok) return serialResult;

    if (usbResult.usbDriverLocked) {
      return usbResult;
    }

    return {
      ok: false,
      error: usbResult.error || serialResult.error || 'No direct USB/Serial printer available.',
    };
  });
}
