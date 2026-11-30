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
  total: number;
  isPaid: boolean;
  paymentMethod: string;
  orderStage: string;
  footerNotice: string;
  logoSrc?: string;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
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

function drawDashedDivider(ctx: CanvasRenderingContext2D, y: number, padX: number, width: number) {
  ctx.save();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.restore();
}

export async function renderThermalReceiptPng(
  input: ThermalReceiptRenderInput,
  marginMm = 2
): Promise<{ dataUrl: string; canvas: HTMLCanvasElement; heightMm: number }> {
  const width = 576;
  const padX = 18;
  const innerWidth = width - padX * 2;
  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d')!;

  const logoImg = await loadImageElement(input.logoSrc || '/logo/logo_bl.svg');

  measureCtx.font = '600 18px "Courier New", Consolas, monospace';
  const itemRows: Array<{ wrappedName: string[]; qtyRate: string; totalStr: string }> = [];
  for (const it of input.items) {
    const wrappedName = wrapLines(measureCtx, it.name || 'Item', 240);
    itemRows.push({
      wrappedName,
      qtyRate: `${it.quantity} x ₹${(it.unitPrice / 100).toFixed(0)}`,
      totalStr: `₹${(it.lineTotal / 100).toFixed(2)}`,
    });
  }

  measureCtx.font = '500 17px "Courier New", Consolas, monospace';
  const footerLines = wrapLines(measureCtx, input.footerNotice || 'Thank you!', innerWidth);

  let totalHeight = 20;
  if (logoImg) totalHeight += 68;
  totalHeight += 36;
  totalHeight += 28;
  totalHeight += 18;
  totalHeight += 3 * 28;
  totalHeight += 18;
  totalHeight += 30;
  for (const row of itemRows) {
    totalHeight += Math.max(1, row.wrappedName.length) * 24 + 8;
  }
  totalHeight += 18;
  totalHeight += 38;
  totalHeight += 26;
  totalHeight += 26;
  totalHeight += 22;
  totalHeight += footerLines.length * 24;
  totalHeight += 28;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  let y = 20;

  if (logoImg) {
    const targetH = 54;
    const ratio = logoImg.naturalWidth && logoImg.naturalHeight ? logoImg.naturalWidth / logoImg.naturalHeight : 1;
    const targetW = Math.max(1, Math.min(200, Math.round(targetH * ratio)));
    const drawX = Math.round((width - targetW) / 2);
    ctx.drawImage(logoImg, drawX, y, targetW, targetH);
    try {
      const imgData = ctx.getImageData(drawX, y, targetW, targetH);
      const pixels = imgData.data;
      for (let i = 0; i < pixels.length; i += 4) {
        const alpha = pixels[i + 3] ?? 255;
        const lum = 0.299 * (pixels[i] ?? 255) + 0.587 * (pixels[i + 1] ?? 255) + 0.114 * (pixels[i + 2] ?? 255);
        if (alpha > 80 && lum < 200) {
          pixels[i] = 0;
          pixels[i + 1] = 0;
          pixels[i + 2] = 0;
          pixels[i + 3] = 255;
        } else {
          pixels[i] = 255;
          pixels[i + 1] = 255;
          pixels[i + 2] = 255;
          pixels[i + 3] = 255;
        }
      }
      ctx.putImageData(imgData, drawX, y);
    } catch {}
    y += 68;
  }

  ctx.textAlign = 'center';
  ctx.font = '900 28px "Inter", Arial, sans-serif';
  ctx.fillText('CAFETERIA CEV', width / 2, y);
  y += 34;

  ctx.font = '700 18px "Courier New", Consolas, monospace';
  ctx.fillText('RECEIPT', width / 2, y);
  y += 30;

  drawDashedDivider(ctx, y, padX, width);
  y += 16;

  const drawKv = (label: string, val: string) => {
    ctx.textAlign = 'left';
    ctx.font = '600 18px "Courier New", Consolas, monospace';
    ctx.fillText(label, padX, y);
    ctx.textAlign = 'right';
    ctx.font = '700 18px "Courier New", Consolas, monospace';
    ctx.fillText(val, width - padX, y);
    y += 28;
  };

  drawKv('Order #:', input.orderNumber);
  drawKv('Customer:', input.customerName);
  drawKv('Time:', input.timeLabel);

  y += 4;
  drawDashedDivider(ctx, y, padX, width);
  y += 16;

  ctx.font = '800 16px "Courier New", Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('ITEM', padX, y);
  ctx.textAlign = 'right';
  ctx.fillText('QTY x RATE', width - 145, y);
  ctx.fillText('TOTAL', width - padX, y);
  y += 28;

  for (const row of itemRows) {
    const startY = y;
    ctx.textAlign = 'left';
    ctx.font = '600 18px "Courier New", Consolas, monospace';
    row.wrappedName.forEach((line, lineIdx) => {
      ctx.fillText(line, padX, startY + lineIdx * 24);
    });
    ctx.textAlign = 'right';
    ctx.font = '600 18px "Courier New", Consolas, monospace';
    ctx.fillText(row.qtyRate, width - 145, startY);
    ctx.font = '700 18px "Courier New", Consolas, monospace';
    ctx.fillText(row.totalStr, width - padX, startY);
    y += Math.max(1, row.wrappedName.length) * 24 + 8;
  }

  y += 6;
  drawDashedDivider(ctx, y, padX, width);
  y += 16;

  ctx.textAlign = 'left';
  ctx.font = '900 22px "Courier New", Consolas, monospace';
  ctx.fillText(input.isPaid ? 'TOTAL PAID:' : 'TOTAL (PAY LATER):', padX, y);
  ctx.textAlign = 'right';
  ctx.font = '900 24px "Courier New", Consolas, monospace';
  ctx.fillText(`₹${(input.total / 100).toFixed(2)}`, width - padX, y - 2);
  y += 38;

  const paymentMethodLabel = input.paymentMethod === 'pay_later' ? 'PAY LATER (STAFF)' : input.paymentMethod.toUpperCase();
  ctx.textAlign = 'left';
  ctx.font = '600 17px "Courier New", Consolas, monospace';
  ctx.fillText('Payment Method:', padX, y);
  ctx.textAlign = 'right';
  ctx.font = '700 17px "Courier New", Consolas, monospace';
  ctx.fillText(paymentMethodLabel, width - padX, y);
  y += 26;

  ctx.textAlign = 'left';
  ctx.font = '600 17px "Courier New", Consolas, monospace';
  ctx.fillText('Order Status:', padX, y);
  ctx.textAlign = 'right';
  ctx.font = '700 17px "Courier New", Consolas, monospace';
  ctx.fillText(input.orderStage || 'COLLECTED', width - padX, y);
  y += 28;

  drawDashedDivider(ctx, y, padX, width);
  y += 16;

  ctx.textAlign = 'center';
  ctx.font = '600 17px "Courier New", Consolas, monospace';
  for (const line of footerLines) {
    ctx.fillText(line, width / 2, y);
    y += 24;
  }

  const contentWidthMm = Math.max(40, 76.2 - Math.max(0, marginMm) * 2);
  const heightMm = Math.max(
    80,
    Math.ceil((canvas.height / canvas.width) * contentWidthMm + Math.max(0, marginMm) * 2 + 6)
  );

  return {
    dataUrl: canvas.toDataURL('image/png'),
    canvas,
    heightMm,
  };
}

function padPair(left: string, right: string, width = 42): string {
  const cleanL = left.trim();
  const cleanR = right.trim();
  const spaces = Math.max(1, width - cleanL.length - cleanR.length);
  return `${cleanL}${' '.repeat(spaces)}${cleanR}`;
}

function centerLine(text: string, width = 42): string {
  const clean = text.trim();
  if (clean.length >= width) return clean;
  const leftPad = Math.floor((width - clean.length) / 2);
  return `${' '.repeat(leftPad)}${clean}`;
}

export function buildThermalPlainTextLines(input: ThermalReceiptRenderInput): string {
  const sep = '-'.repeat(42);
  const lines: string[] = [
    centerLine('CAFETERIA CEV'),
    centerLine('RECEIPT'),
    sep,
    padPair('Order #:', input.orderNumber),
    padPair('Customer:', input.customerName),
    padPair('Time:', input.timeLabel),
    sep,
    padPair('ITEM', 'QTY   TOTAL'),
  ];

  for (const it of input.items) {
    const qtyRate = `${it.quantity}x${(it.unitPrice / 100).toFixed(0)}`;
    const totalStr = `Rs.${(it.lineTotal / 100).toFixed(2)}`;
    const rightCol = `${qtyRate} ${totalStr}`;
    const maxName = Math.max(10, 41 - rightCol.length);
    const trimmedName = (it.name || 'Item').slice(0, maxName);
    lines.push(padPair(trimmedName, rightCol));
  }

  const methodLabel = input.paymentMethod === 'pay_later' ? 'PAY LATER (STAFF)' : input.paymentMethod.toUpperCase();
  lines.push(
    sep,
    padPair(input.isPaid ? 'TOTAL PAID:' : 'TOTAL (PAY LATER):', `Rs.${(input.total / 100).toFixed(2)}`),
    padPair('Payment Method:', methodLabel),
    padPair('Order Status:', input.orderStage || 'COLLECTED'),
    sep,
    centerLine(input.footerNotice || 'Thank you for dining!'),
  );

  return lines.join('\n');
}

function canvasToEscPosRaster(canvas: HTMLCanvasElement, copies: number): Uint8Array {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.getImageData(0, 0, w, h).data;
  const widthBytes = Math.ceil(w / 8);
  const rasterBytes = new Uint8Array(widthBytes * h);

  for (let y = 0; y < h; y++) {
    for (let xByte = 0; xByte < widthBytes; xByte++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = xByte * 8 + bit;
        if (x < w) {
          const idx = (y * w + x) * 4;
          const lum = 0.299 * (imgData[idx] ?? 255) + 0.587 * (imgData[idx + 1] ?? 255) + 0.114 * (imgData[idx + 2] ?? 255);
          if (lum < 160) {
            byte |= 1 << (7 - bit);
          }
        }
      }
      rasterBytes[y * widthBytes + xByte] = byte;
    }
  }

  const xL = widthBytes & 0xff;
  const xH = (widthBytes >> 8) & 0xff;
  const yL = h & 0xff;
  const yH = (h >> 8) & 0xff;

  const singleTicket = new Uint8Array(2 + 8 + rasterBytes.length + 4);
  singleTicket.set([0x1b, 0x40], 0);
  singleTicket.set([0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH], 2);
  singleTicket.set(rasterBytes, 10);
  singleTicket.set([0x1d, 0x56, 0x42, 0x10], 10 + rasterBytes.length);

  const count = Math.max(1, copies);
  const combined = new Uint8Array(singleTicket.length * count);
  for (let i = 0; i < count; i++) {
    combined.set(singleTicket, i * singleTicket.length);
  }
  return combined;
}

export async function printCanvasViaEscPosIfPaired(
  canvas: HTMLCanvasElement,
  selectedPrinterId: string,
  copies: number
): Promise<boolean> {
  if (!selectedPrinterId || selectedPrinterId === 'system-default') return false;
  const nav = navigator as any;
  const payload = canvasToEscPosRaster(canvas, copies);

  if (selectedPrinterId.startsWith('usb:') && nav.usb?.getDevices) {
    try {
      const devices = await nav.usb.getDevices();
      const parts = selectedPrinterId.split(':');
      const vid = Number(parts[1]);
      const pid = Number(parts[2]);
      const dev = devices.find((d: any) => d.vendorId === vid && d.productId === pid);
      if (dev) {
        if (!dev.opened) await dev.open();
        if (!dev.configuration) await dev.selectConfiguration(1);
        const iface = dev.configuration.interfaces[0];
        await dev.claimInterface(iface.interfaceNumber);
        const outEp = iface.alternate.endpoints.find((ep: any) => ep.direction === 'out');
        if (outEp) {
          await dev.transferOut(outEp.endpointNumber, payload);
          return true;
        }
      }
    } catch {
      return false;
    }
  }

  if (selectedPrinterId.startsWith('serial:') && nav.serial?.getPorts) {
    try {
      const ports = await nav.serial.getPorts();
      const idx = Number(selectedPrinterId.split(':')[1] || '0');
      const port = ports[idx];
      if (port) {
        if (!port.readable && !port.writable) {
          await port.open({ baudRate: 9600 });
        }
        if (port.writable) {
          const writer = port.writable.getWriter();
          await writer.write(payload);
          writer.releaseLock();
          return true;
        }
      }
    } catch {
      return false;
    }
  }

  return false;
}
