export interface ThermalReceiptItemInput {
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ThermalReceiptRenderInput {
  orderNumber: string;
  customerName: string;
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
    const v = lum < 205 ? 0 : 255;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
}

export async function renderThermalReceiptPng(
  input: ThermalReceiptRenderInput,
  marginMm = 0
): Promise<ThermalRenderResult> {
  const S = RENDER_SCALE;
  const W = CANVAS_WIDTH;
  const sidePad = 24 * S + Math.max(0, Math.round(marginMm * 8 * S));
  const contentWidth = W - sidePad * 2;
  const rightX = W - sidePad;

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = `600 ${21 * S}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

  const prewrappedItems = input.items.map((item) => {
    const wrappedName = wrapTextLines(mCtx, item.name, contentWidth - 190 * S);
    return {
      item,
      nameLines: wrappedName.length > 0 ? wrappedName : [item.name],
    };
  });

  mCtx.font = `700 ${18 * S}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  const footerLines = wrapTextLines(
    mCtx,
    input.footerNotice || 'Thank you for dining at College Cafeteria!',
    contentWidth
  );

  const logoSrc = await getPreloadedLogoDataUrl(input.logoSrc || '/logo/logo_bl.svg');
  const logoImg = logoSrc ? await loadImageElement(logoSrc) : null;

  let estimatedHeight = 20 * S;
  estimatedHeight += logoImg ? 78 * S : 10 * S;
  estimatedHeight += 72 * S;
  estimatedHeight += 108 * S;
  estimatedHeight += 38 * S;
  for (const row of prewrappedItems) {
    estimatedHeight += Math.max(1, row.nameLines.length) * 28 * S + 10 * S;
  }
  estimatedHeight += 165 * S;
  estimatedHeight += Math.max(1, footerLines.length) * 24 * S;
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

  ctx.textAlign = 'center';
  ctx.font = `900 ${28 * S}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillText('CAFETERIA CEV', W / 2, y);
  y += 34 * S;

  ctx.font = `800 ${19 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.fillText('RECEIPT', W / 2, y);
  y += 28 * S;

  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  const drawKv = (label: string, value: string) => {
    ctx.textAlign = 'left';
    ctx.font = `700 ${20 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillText(label, sidePad, y);
    ctx.textAlign = 'right';
    ctx.font = `900 ${20 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillText(value, rightX, y);
    y += 28 * S;
  };

  drawKv('Order #:', input.orderNumber);
  drawKv('Customer:', input.customerName.slice(0, 24));
  drawKv('Time:', input.timeLabel);

  y += 6 * S;
  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  ctx.textAlign = 'left';
  ctx.font = `900 ${18 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.fillText('ITEM', sidePad, y);
  ctx.textAlign = 'right';
  ctx.fillText('QTY x RATE', rightX - 96 * S, y);
  ctx.fillText('TOTAL', rightX, y);
  y += 26 * S;

  for (const row of prewrappedItems) {
    const { item, nameLines } = row;
    ctx.textAlign = 'left';
    ctx.font = `700 ${20 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    nameLines.forEach((line, idx) => {
      ctx.fillText(line, sidePad, y + idx * 26 * S);
    });

    ctx.textAlign = 'right';
    ctx.font = `700 ${19 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillText(`${item.quantity} x ₹${(item.unitPrice / 100).toFixed(0)}`, rightX - 96 * S, y);
    ctx.font = `900 ${20 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillText(`₹${(item.lineTotal / 100).toFixed(2)}`, rightX, y);

    y += Math.max(1, nameLines.length) * 26 * S + 8 * S;
  }

  y += 6 * S;
  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  ctx.textAlign = 'left';
  ctx.font = `900 ${24 * S}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(input.isPaid ? 'TOTAL PAID:' : 'TOTAL (PAY LATER):', sidePad, y);
  ctx.textAlign = 'right';
  ctx.fillText(`₹${(input.total / 100).toFixed(2)}`, rightX, y);
  y += 34 * S;

  const methodLabel =
    input.paymentMethod === 'pay_later'
      ? 'PAY LATER (STAFF)'
      : input.paymentMethod.toUpperCase();

  ctx.font = `700 ${19 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.textAlign = 'left';
  ctx.fillText('Payment Method:', sidePad, y);
  ctx.textAlign = 'right';
  ctx.font = `900 ${19 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.fillText(methodLabel, rightX, y);
  y += 26 * S;

  ctx.textAlign = 'left';
  ctx.font = `700 ${19 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.fillText('Order Status:', sidePad, y);
  ctx.textAlign = 'right';
  ctx.font = `900 ${19 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.fillText(input.orderStage, rightX, y);
  y += 30 * S;

  drawDashedLine(ctx, sidePad, rightX, y);
  y += 14 * S;

  ctx.textAlign = 'center';
  ctx.font = `700 ${18 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  footerLines.forEach((line) => {
    ctx.fillText(line, W / 2, y);
    y += 23 * S;
  });

  const finalHeight = Math.max(200 * S, y + 16 * S);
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

export function buildThermalPlainTextLines(input: ThermalReceiptRenderInput): string {
  const divider = '------------------------------------------';
  const lines: string[] = [
    '             CAFETERIA CEV                ',
    '                RECEIPT                   ',
    divider,
    `Order #: ${input.orderNumber}`,
    `Customer: ${input.customerName}`,
    `Time: ${input.timeLabel}`,
    divider,
    'ITEM                QTY x RATE       TOTAL',
  ];

  input.items.forEach((item) => {
    const qtyRate = `${item.quantity}xRs.${(item.unitPrice / 100).toFixed(0)}`;
    const tot = `Rs.${(item.lineTotal / 100).toFixed(2)}`;
    const namePart = item.name.slice(0, 19).padEnd(19, ' ');
    lines.push(`${namePart} ${qtyRate.padStart(10, ' ')} ${tot.padStart(11, ' ')}`);
  });

  const methodLabel =
    input.paymentMethod === 'pay_later'
      ? 'PAY LATER (STAFF)'
      : input.paymentMethod.toUpperCase();

  lines.push(divider);
  lines.push(
    `${input.isPaid ? 'TOTAL PAID:' : 'TOTAL (PAY LATER):'} Rs.${(input.total / 100).toFixed(2)}`
  );
  lines.push(`Payment Method: ${methodLabel}`);
  lines.push(`Order Status: ${input.orderStage}`);
  lines.push(divider);
  lines.push(input.footerNotice || 'Thank you for dining at College Cafeteria!');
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

function canvasToEscPosRasterPayload(sourceCanvas: HTMLCanvasElement, copies: number): Uint8Array {
  const thermalCanvas = downsampleForThermalHead(sourceCanvas);
  const ctx = thermalCanvas.getContext('2d')!;
  const width = thermalCanvas.width;
  const height = thermalCanvas.height;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  const bytesPerRow = Math.ceil(width / 8);
  const header = [0x1b, 0x40, 0x1d, 0x76, 0x30, 0x00];
  const xL = bytesPerRow & 0xff;
  const xH = (bytesPerRow >> 8) & 0xff;
  const yL = height & 0xff;
  const yH = (height >> 8) & 0xff;

  const raster = new Uint8Array(bytesPerRow * height);
  for (let row = 0; row < height; row++) {
    for (let colByte = 0; colByte < bytesPerRow; colByte++) {
      let byteVal = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = colByte * 8 + bit;
        if (x < width) {
          const idx = (row * width + x) * 4;
          const lum = ((imgData[idx] ?? 255) + (imgData[idx + 1] ?? 255) + (imgData[idx + 2] ?? 255)) / 3;
          if (lum < 165) {
            byteVal |= 1 << (7 - bit);
          }
        }
      }
      raster[row * bytesPerRow + colByte] = byteVal;
    }
  }

  const cutAndFeed = [0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x0a];
  const copyBlockLen = header.length + 4 + raster.length + cutAndFeed.length;
  const totalBytes = new Uint8Array(copyBlockLen * Math.max(1, copies));

  for (let c = 0; c < Math.max(1, copies); c++) {
    const base = c * copyBlockLen;
    totalBytes.set([...header, xL, xH, yL, yH], base);
    totalBytes.set(raster, base + header.length + 4);
    totalBytes.set(cutAndFeed, base + header.length + 4 + raster.length);
  }

  return totalBytes;
}

function buildEscPosTextPayload(text: string, copies: number): Uint8Array {
  const sanitized = text.replace(/[^\x09\x0a\x0d\x20-\x7e]/g, ' ');
  const textBytes = new TextEncoder().encode(sanitized);
  const initBytes = [0x1b, 0x40];
  const cutBytes = [0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x0a];
  const blockLen = initBytes.length + textBytes.length + cutBytes.length;
  const out = new Uint8Array(blockLen * Math.max(1, copies));

  for (let c = 0; c < Math.max(1, copies); c++) {
    const base = c * blockLen;
    out.set(initBytes, base);
    out.set(textBytes, base + initBytes.length);
    out.set(cutBytes, base + initBytes.length + textBytes.length);
  }
  return out;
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

async function sendBytesOverUsb(payload: Uint8Array, preferredPrinterId?: string): Promise<boolean> {
  try {
    const navUsb = (navigator as any).usb;
    if (!navUsb || typeof navUsb.getDevices !== 'function') return false;
    const devices: any[] = await navUsb.getDevices();
    if (!devices || devices.length === 0) return false;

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

    if (!target) return false;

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
      return false;
    }

    await target.claimInterface(iface.interfaceNumber);
    const outEp = iface.alternates?.[0]?.endpoints?.find(
      (e: any) => e.direction === 'out'
    );
    if (!outEp) {
      await target.close();
      return false;
    }

    const chunkSize = 1024;
    for (let offset = 0; offset < payload.length; offset += chunkSize) {
      await target.transferOut(outEp.endpointNumber, payload.slice(offset, offset + chunkSize));
    }

    await target.close();
    return true;
  } catch {
    return false;
  }
}

async function sendBytesOverSerial(payload: Uint8Array, preferredPrinterId?: string): Promise<boolean> {
  try {
    const navSerial = (navigator as any).serial;
    if (!navSerial || typeof navSerial.getPorts !== 'function') return false;
    const ports: any[] = await navSerial.getPorts();
    if (!ports || ports.length === 0) return false;

    let targetPort = ports[0];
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

    if (!targetPort.readable && !targetPort.writable) {
      await targetPort.open({ baudRate: 9600 });
    }
    const writer = targetPort.writable?.getWriter();
    if (!writer) return false;

    await writer.write(payload);
    writer.releaseLock();
    return true;
  } catch {
    return false;
  }
}

export async function printCanvasViaEscPosIfPaired(
  canvas: HTMLCanvasElement,
  preferredPrinterId?: string,
  copies = 1
): Promise<boolean> {
  const payload = canvasToEscPosRasterPayload(canvas, copies);

  if (preferredPrinterId?.startsWith('serial:')) {
    const serialOk = await sendBytesOverSerial(payload, preferredPrinterId);
    if (serialOk) return true;
  }

  const usbOk = await sendBytesOverUsb(payload, preferredPrinterId);
  if (usbOk) return true;

  return sendBytesOverSerial(payload, preferredPrinterId);
}

export async function printTextViaEscPosIfPaired(
  text: string,
  preferredPrinterId?: string,
  copies = 1
): Promise<boolean> {
  const payload = buildEscPosTextPayload(text, copies);

  if (preferredPrinterId?.startsWith('serial:')) {
    const serialOk = await sendBytesOverSerial(payload, preferredPrinterId);
    if (serialOk) return true;
  }

  const usbOk = await sendBytesOverUsb(payload, preferredPrinterId);
  if (usbOk) return true;

  return sendBytesOverSerial(payload, preferredPrinterId);
}
