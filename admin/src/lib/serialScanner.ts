import type { SerialBaudRate } from './printerSettings';

export type SerialScannerStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

let serialOperationQueue: Promise<void> = Promise.resolve();
let lastCloseTimestamp = 0;

function enqueueSerialOperation<T>(task: () => Promise<T>): Promise<T> {
  const run = serialOperationQueue.then(task, task);
  serialOperationQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator && Boolean((navigator as any).serial?.getPorts);
}

export function extractSerialPortUsbIds(port: any): {
  usbVendorId: number | null;
  usbProductId: number | null;
} {
  const info = typeof port?.getInfo === 'function' ? port.getInfo() : {};
  return {
    usbVendorId: typeof info.usbVendorId === 'number' ? info.usbVendorId : null,
    usbProductId: typeof info.usbProductId === 'number' ? info.usbProductId : null,
  };
}

export function parseSerialPortIndex(deviceId: string | null | undefined, prefix: string): number | null {
  if (!deviceId || !deviceId.startsWith(prefix)) return null;
  const rawIndex = deviceId.slice(prefix.length).split(':')[0];
  const parsed = Number(rawIndex);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function formatSerialPortLabel(port: any, index: number, prefixLabel: string): string {
  const { usbVendorId, usbProductId } = extractSerialPortUsbIds(port);
  if (usbVendorId !== null) {
    const vid = `0x${usbVendorId.toString(16).toUpperCase().padStart(4, '0')}`;
    const pid = usbProductId !== null ? `:${usbProductId.toString(16).toUpperCase().padStart(4, '0')}` : '';
    return `${prefixLabel} (USB-COM ${vid}${pid})`;
  }
  return `${prefixLabel} (COM #${index + 1})`;
}

export function findMatchingScannerPort(
  ports: any[],
  options: {
    scannerId?: string | null;
    usbVendorId?: number | null;
    usbProductId?: number | null;
    printerId?: string | null;
  }
): { port: any; index: number } | null {
  if (!Array.isArray(ports) || ports.length === 0) return null;
  const printerIdx = parseSerialPortIndex(options.printerId, 'serial:');

  if (options.usbVendorId !== null && options.usbVendorId !== undefined) {
    const idxByUsb = ports.findIndex((p, idx) => {
      if (idx === printerIdx) return false;
      const ids = extractSerialPortUsbIds(p);
      if (ids.usbVendorId !== options.usbVendorId) return false;
      if (options.usbProductId !== null && options.usbProductId !== undefined) {
        return ids.usbProductId === options.usbProductId;
      }
      return true;
    });
    if (idxByUsb !== -1 && ports[idxByUsb]) {
      return { port: ports[idxByUsb], index: idxByUsb };
    }
  }

  const savedIdx = parseSerialPortIndex(options.scannerId, 'serial-scan:');
  if (savedIdx !== null && savedIdx !== printerIdx && ports[savedIdx]) {
    return { port: ports[savedIdx], index: savedIdx };
  }

  return null;
}

async function openSerialPortWithRetry(
  port: any,
  baudRate: SerialBaudRate,
  isCancelled: () => boolean
): Promise<void> {
  const openOpts = {
    baudRate: baudRate || 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
  };

  for (let attempt = 0; attempt < 4; attempt++) {
    if (isCancelled()) return;

    const sinceClose = Date.now() - lastCloseTimestamp;
    if (sinceClose >= 0 && sinceClose < 100) {
      await waitMs(100 - sinceClose);
    }
    if (isCancelled()) return;

    if (port.readable && !port.readable.locked) {
      return;
    }

    try {
      await port.open(openOpts);
      return;
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      const name = String(err?.name || '');
      const isAlreadyOpen = name === 'InvalidStateError' || /already open/i.test(msg);

      if (isAlreadyOpen) {
        if (port.readable && !port.readable.locked) {
          return;
        }
        await waitMs(120);
        try {
          if (port.readable && !port.readable.locked) {
            await port.close();
            lastCloseTimestamp = Date.now();
          }
        } catch {}
      }

      if (attempt === 3) {
        throw err;
      }
      await waitMs(140 * (attempt + 1));
    }
  }
}

export async function connectSerialScanner({
  scannerId,
  usbVendorId,
  usbProductId,
  printerId,
  baudRate = 9600,
  onScan,
  onStatus,
  onCableReconnect,
}: {
  scannerId?: string | null;
  usbVendorId?: number | null;
  usbProductId?: number | null;
  printerId?: string | null;
  baudRate?: SerialBaudRate;
  onScan: (payload: string) => void;
  onStatus?: (status: SerialScannerStatus, message?: string) => void;
  onCableReconnect?: () => void;
}): Promise<() => Promise<void>> {
  if (!isWebSerialSupported()) {
    onStatus?.('disconnected');
    return async () => {};
  }

  const navSerial = (navigator as any).serial;
  let closed = false;
  let activePort: any = null;
  let reader: ReadableStreamDefaultReader<string> | null = null;
  let readableStreamClosed: Promise<void> | null = null;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let cleanupPromise: Promise<void> | null = null;

  const releaseStreamsAndPort = async (closePort = true) => {
    if (cleanupPromise) return cleanupPromise;
    cleanupPromise = (async () => {
      const portRef = activePort;
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      try {
        if (reader) {
          await reader.cancel();
        }
      } catch {}
      try {
        if (readableStreamClosed) {
          await readableStreamClosed.catch(() => {});
          readableStreamClosed = null;
        }
      } catch {}
      if (reader) {
        try {
          reader.releaseLock();
        } catch {}
        reader = null;
      }
      if (closePort && portRef) {
        try {
          await portRef.close();
          lastCloseTimestamp = Date.now();
        } catch {}
      }
      activePort = null;
    })();

    try {
      await cleanupPromise;
    } finally {
      cleanupPromise = null;
    }
  };

  const handleSerialDisconnect = (event: any) => {
    if (closed) return;
    if (!activePort || event?.target === activePort) {
      void enqueueSerialOperation(() => releaseStreamsAndPort(false)).then(() => {
        if (!closed) {
          onStatus?.('disconnected', 'QR scanner USB cable unplugged.');
        }
      });
    }
  };

  const handleSerialConnect = (event: any) => {
    if (closed || activePort) return;
    const connectedIds = extractSerialPortUsbIds(event?.target);
    if (
      usbVendorId !== null &&
      usbVendorId !== undefined &&
      connectedIds.usbVendorId === usbVendorId &&
      (usbProductId === null || usbProductId === undefined || connectedIds.usbProductId === usbProductId)
    ) {
      onCableReconnect?.();
    }
  };

  if (typeof navSerial.addEventListener === 'function') {
    navSerial.addEventListener('disconnect', handleSerialDisconnect);
    navSerial.addEventListener('connect', handleSerialConnect);
  }

  const stop = async () => {
    closed = true;
    if (typeof navSerial.removeEventListener === 'function') {
      navSerial.removeEventListener('disconnect', handleSerialDisconnect);
      navSerial.removeEventListener('connect', handleSerialConnect);
    }
    await enqueueSerialOperation(() => releaseStreamsAndPort(true));
    onStatus?.('disconnected');
  };

  const start = async () => {
    try {
      onStatus?.('connecting');

      const opened = await enqueueSerialOperation(async () => {
        if (closed) return false;

        const ports: any[] = await navSerial.getPorts();
        const matched = findMatchingScannerPort(ports, {
          scannerId,
          usbVendorId,
          usbProductId,
          printerId,
        });

        if (!matched) {
          if (!closed) {
            onStatus?.('disconnected', 'Configured QR scanner COM port is not connected.');
          }
          return false;
        }

        const port = matched.port;
        activePort = port;

        await openSerialPortWithRetry(port, baudRate, () => closed);
        if (closed) {
          await releaseStreamsAndPort(true);
          return false;
        }

        if (!port.readable) {
          onStatus?.('error', 'COM scanner port opened without a readable stream.');
          return false;
        }

        const textDecoder = new TextDecoderStream();
        readableStreamClosed = port.readable.pipeTo(textDecoder.writable);
        reader = textDecoder.readable.getReader();
        return true;
      });

      if (!opened || closed || !reader) {
        return;
      }

      onStatus?.('connected');
      let buffer = '';

      const emitLine = (rawLine: string) => {
        const cleaned = rawLine.replace(/^[\r\n]+|[\r\n]+$/g, '');
        if (cleaned.trim().length > 0) {
          onScan(cleaned);
        }
      };

      const flushRemainingBuffer = () => {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        const pending = buffer;
        buffer = '';
        emitLine(pending);
      };

      while (!closed && reader) {
        const { value, done } = await reader.read();
        if (done || closed) break;
        if (typeof value === 'string' && value.length > 0) {
          if (flushTimer) {
            clearTimeout(flushTimer);
            flushTimer = null;
          }
          buffer += value;
          let termIdx = buffer.search(/[\r\n]/);
          while (termIdx !== -1) {
            const segment = buffer.slice(0, termIdx);
            const rest = buffer.slice(termIdx + 1);
            buffer = rest.startsWith('\n') && buffer[termIdx] === '\r' ? rest.slice(1) : rest;
            emitLine(segment);
            termIdx = buffer.search(/[\r\n]/);
          }
          if (buffer.trim().length > 0) {
            flushTimer = setTimeout(flushRemainingBuffer, 150);
          }
        }
      }
    } catch (err: any) {
      if (!closed) {
        onStatus?.(
          'error',
          err?.message ? `COM scanner error: ${err.message}` : 'Unable to read from Serial/COM scanner.'
        );
      }
    } finally {
      if (!closed) {
        await enqueueSerialOperation(() => releaseStreamsAndPort(true));
      }
    }
  };

  void start();
  return stop;
}
