'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AdminSidebar } from '../../components/AdminSidebar';
import { Footer } from '../../components/Footer';
import { useAdminAuth } from '../../context/AdminAuthContext';
import jsQR from 'jsqr';
import {
  Wallet,
  QrCode,
  Camera,
  CameraOff,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  Plug,
  Unplug,
  X,
} from 'lucide-react';
import {
  loadPrinterSettings,
  savePrinterSettings,
} from '../../lib/printerSettings';
import {
  connectSerialScanner,
  extractSerialPortUsbIds,
  formatSerialPortLabel,
  isWebSerialSupported,
  type SerialScannerStatus,
} from '../../lib/serialScanner';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstYmd(offsetDays = 0): string {
  const istNow = new Date(Date.now() + IST_OFFSET_MS + offsetDays * 24 * 60 * 60 * 1000);
  return istNow.toISOString().slice(0, 10);
}

interface VerifiedStudentTarget {
  qr_token: string;
  expires_at: string;
  id: string;
  display_name: string;
  email: string | null;
  phone: string | null;
  account_type: string;
  balance_paise: number;
}

interface RechargeLedgerRow {
  id: string;
  wallet_user_id: string;
  student_name: string;
  student_email: string | null;
  entry_type: string;
  source_channel: string;
  amount_paise: number;
  balance_after_paise: number;
  actor_name: string | null;
  razorpay_payment_id: string | null;
  note: string | null;
  created_at: string;
}

interface RechargeSummary {
  total_count: number;
  store_cash_paise: number;
  online_topup_paise: number;
  total_recharged_paise: number;
}

const AMOUNT_PRESETS_RUPEES = [50, 100, 200, 500, 1000];

export default function AdminRechargePage() {
  const router = useRouter();
  const {
    adminUser,
    isUnauthorized,
    loading: authLoading,
    session,
    role,
    canAccessRecharge,
  } = useAdminAuth();

  const [qrInput, setQrInput] = useState('');
  const [verifyingQr, setVerifyingQr] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedStudent, setVerifiedStudent] = useState<VerifiedStudentTarget | null>(null);

  const [amountRupees, setAmountRupees] = useState('100');
  const [cashNote, setCashNote] = useState('');
  const [submittingRecharge, setSubmittingRecharge] = useState(false);
  const [rechargeError, setRechargeError] = useState<string | null>(null);
  const [rechargeSuccess, setRechargeSuccess] = useState<{
    studentName: string;
    creditedPaise: number;
    newBalancePaise: number;
    txId: string;
  } | null>(null);

  const [serialSupported, setSerialSupported] = useState(true);
  const [serialStatus, setSerialStatus] = useState<SerialScannerStatus>('disconnected');
  const [serialMessage, setSerialMessage] = useState<string | null>(null);
  const [scannerDeviceName, setScannerDeviceName] = useState<string | null>(null);
  const serialStopRef = useRef<(() => Promise<void>) | null>(null);
  const [serialReconnectTrigger, setSerialReconnectTrigger] = useState(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastScanTsRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedDate, setSelectedDate] = useState<string>(getIstYmd(0));
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyRows, setHistoryRows] = useState<RechargeLedgerRow[]>([]);
  const [historySummary, setHistorySummary] = useState<RechargeSummary | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    setSerialSupported(isWebSerialSupported());
    const cfg = loadPrinterSettings();
    setScannerDeviceName(cfg.selectedScannerName || null);
  }, []);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.push('/login');
      } else if (isUnauthorized || !canAccessRecharge) {
        if (role === 'printer') {
          router.push('/printer');
        } else if (role === 'staff') {
          router.push('/staff');
        } else {
          router.push('/unauthorized');
        }
      }
    }
  }, [adminUser, isUnauthorized, canAccessRecharge, role, authLoading, router]);

  const stopCamera = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const loadHistory = useCallback(async () => {
    if (!session?.access_token || !canAccessRecharge) return;
    setLoadingHistory(true);
    try {
      const url = new URL(`${API_BASE_URL}/api/v1/admin/wallet/recharges`);
      if (selectedDate) url.searchParams.set('date', selectedDate);
      if (sourceFilter !== 'all') url.searchParams.set('source', sourceFilter);
      if (historySearch.trim()) url.searchParams.set('search', historySearch.trim());
      url.searchParams.set('limit', '100');

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setHistoryRows(Array.isArray(json.data.items) ? json.data.items : []);
        setHistorySummary({
          total_count: Number(json.data.count || 0),
          store_cash_paise: Number(json.data.store_cash_total_paise || 0),
          online_topup_paise: Number(json.data.online_topup_total_paise || 0),
          total_recharged_paise: Number(json.data.total_intake_paise || 0),
        });
      }
    } catch {
    } finally {
      setLoadingHistory(false);
    }
  }, [session?.access_token, canAccessRecharge, selectedDate, sourceFilter, historySearch]);

  useEffect(() => {
    if (adminUser && !isUnauthorized && canAccessRecharge) {
      loadHistory();
    }
  }, [adminUser, isUnauthorized, canAccessRecharge, loadHistory]);

  const verifyStoreQrToken = useCallback(
    async (rawToken: string) => {
      const cleaned = rawToken.trim();
      if (!cleaned || !session?.access_token) return;

      setVerifyingQr(true);
      setVerifyError(null);
      setRechargeError(null);
      setRechargeSuccess(null);

      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/admin/wallet/verify-store-qr`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ qr_token: cleaned }),
        });
        const json = await res.json();
        if (!res.ok || !json.success || !json.data?.student) {
          throw new Error(
            json.error?.message ||
              json.error?.issues?.[0]?.message ||
              'Unable to verify Student Store QR.'
          );
        }

        const student = json.data.student;
        setVerifiedStudent({
          qr_token: String(json.data.qr_token || cleaned),
          expires_at: String(json.data.expires_at || ''),
          id: String(student.id || ''),
          display_name: String(student.display_name || student.email || 'Student'),
          email: student.email ? String(student.email) : null,
          phone: student.phone ? String(student.phone) : null,
          account_type: String(student.account_type || 'student'),
          balance_paise: Number(student.balance_paise || 0),
        });
        setQrInput('');
        stopCamera();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Invalid Store QR token';
        setVerifiedStudent(null);
        setVerifyError(msg);
      } finally {
        setVerifyingQr(false);
      }
    },
    [session?.access_token, stopCamera]
  );

  const verifyRef = useRef(verifyStoreQrToken);
  useEffect(() => {
    verifyRef.current = verifyStoreQrToken;
  }, [verifyStoreQrToken]);

  useEffect(() => {
    if (!adminUser || isUnauthorized || !canAccessRecharge) return;
    const cfg = loadPrinterSettings();
    if (!cfg.scannerAutoConnect || (!cfg.selectedScannerId && cfg.scannerUsbVendorId == null)) {
      return;
    }

    let cancelled = false;
    void connectSerialScanner({
      scannerId: cfg.selectedScannerId,
      usbVendorId: cfg.scannerUsbVendorId,
      usbProductId: cfg.scannerUsbProductId,
      printerId: cfg.selectedPrinterId,
      baudRate: cfg.scannerBaudRate,
      onScan: (payload) => {
        if (!cancelled) {
          void verifyRef.current(payload);
        }
      },
      onStatus: (status, message) => {
        if (!cancelled) {
          setSerialStatus(status);
          setSerialMessage(message || null);
        }
      },
      onCableReconnect: () => {
        if (!cancelled) {
          setSerialReconnectTrigger((v) => v + 1);
        }
      },
    }).then((stopFn) => {
      if (cancelled) {
        void stopFn();
      } else {
        serialStopRef.current = stopFn;
      }
    });

    return () => {
      cancelled = true;
      const stopFn = serialStopRef.current;
      serialStopRef.current = null;
      if (stopFn) {
        void stopFn();
      }
    };
  }, [adminUser, isUnauthorized, canAccessRecharge, serialReconnectTrigger]);

  const handleConnectComScanner = async () => {
    if (!isWebSerialSupported()) {
      setSerialSupported(false);
      setSerialMessage('Web Serial is not supported in this browser. Use Chromium on desktop or HID keyboard mode.');
      return;
    }
    try {
      setSerialMessage(null);
      const port = await (navigator as any).serial.requestPort();
      const ids = extractSerialPortUsbIds(port);
      const ports: any[] = await (navigator as any).serial.getPorts();
      const idx = ports.indexOf(port);
      const label = formatSerialPortLabel(port, idx >= 0 ? idx : 0, 'BOXP Scanner');

      const currentCfg = loadPrinterSettings();
      savePrinterSettings({
        ...currentCfg,
        selectedScannerId: idx >= 0 ? `serial-scan:${idx}` : currentCfg.selectedScannerId,
        selectedScannerName: label,
        scannerUsbVendorId: ids.usbVendorId,
        scannerUsbProductId: ids.usbProductId,
        scannerAutoConnect: true,
      });
      setScannerDeviceName(label);
      setSerialReconnectTrigger((v) => v + 1);
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name !== 'NotFoundError') {
        setSerialMessage(err instanceof Error ? err.message : 'Unable to connect scanner COM port.');
      }
    }
  };

  const handleDisconnectComScanner = async () => {
    if (serialStopRef.current) {
      await serialStopRef.current();
      serialStopRef.current = null;
    }
    setSerialStatus('disconnected');
    setSerialMessage('Scanner disconnected cleanly.');
  };

  const scanCameraFrame = useCallback(() => {
    if (!videoRef.current || !streamRef.current) return;
    const video = videoRef.current;
    if (video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      const canvas = canvasRef.current || document.createElement('canvas');
      canvasRef.current = canvas;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
        if (decoded?.data) {
          const now = Date.now();
          if (now - lastScanTsRef.current > 1800) {
            lastScanTsRef.current = now;
            void verifyStoreQrToken(decoded.data);
            return;
          }
        }
      }
    }
    animFrameRef.current = requestAnimationFrame(scanCameraFrame);
  }, [verifyStoreQrToken]);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().then(() => {
            animFrameRef.current = requestAnimationFrame(scanCameraFrame);
          });
        }
      }, 60);
    } catch (err: unknown) {
      setCameraError(err instanceof Error ? err.message : 'Unable to start camera.');
      stopCamera();
    }
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVerifyError(null);
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable');
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height);
      if (!decoded?.data) {
        setVerifyError('No readable QR code found inside the selected image.');
        return;
      }
      await verifyStoreQrToken(decoded.data);
    } catch (err: unknown) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to read QR image.');
    }
  };

  const parsedAmountRupees = Number(amountRupees);
  const parsedAmountPaise = Number.isFinite(parsedAmountRupees) ? Math.round(parsedAmountRupees * 100) : 0;

  const handleConfirmStoreRecharge = async () => {
    if (!verifiedStudent || !session?.access_token) return;
    if (!Number.isInteger(parsedAmountPaise) || parsedAmountPaise < 100 || parsedAmountPaise > 500000) {
      setRechargeError('Enter a cash amount between ₹1 and ₹5,000.');
      return;
    }

    setSubmittingRecharge(true);
    setRechargeError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/wallet/recharge`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          qr_token: verifiedStudent.qr_token,
          amount_paise: parsedAmountPaise,
          note: cashNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(
          json.error?.message ||
            json.error?.issues?.[0]?.message ||
            'Store cash recharge failed.'
        );
      }

      setRechargeSuccess({
        studentName: verifiedStudent.display_name || verifiedStudent.email || 'Student',
        creditedPaise: parsedAmountPaise,
        newBalancePaise: Number(json.data.balance_paise ?? 0),
        txId: String(json.data.transaction?.id || json.data.reference_code || ''),
      });
      setVerifiedStudent((prev) =>
        prev
          ? { ...prev, balance_paise: Number(json.data.balance_paise ?? prev.balance_paise) }
          : null
      );
      setCashNote('');
      await loadHistory();
    } catch (err: unknown) {
      setRechargeError(err instanceof Error ? err.message : 'Unable to credit wallet.');
    } finally {
      setSubmittingRecharge(false);
    }
  };

  if (authLoading || !adminUser || isUnauthorized || !canAccessRecharge) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] text-[#252525]">
        <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] text-[#252525]">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 p-4 sm:p-8 pb-28 md:pb-12">
          <div className="mx-auto max-w-6xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EEEEEE] pb-5">
              <div>
                <h1 className="text-2xl font-black tracking-tight text-[#252525]">
                  Store Wallet Recharge
                </h1>
                <p className="mt-1 text-xs text-[#666666]">
                  Scan a student&apos;s Store QR after collecting cash at the counter to credit prepaid meal funds.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {serialSupported ? (
                  <>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${
                        serialStatus === 'connected'
                          ? 'bg-green-50 border-green-200 text-[#269B62]'
                          : serialStatus === 'connecting'
                            ? 'bg-amber-50 border-amber-200 text-amber-700'
                            : 'bg-white border-[#EEEEEE] text-[#666666]'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          serialStatus === 'connected'
                            ? 'bg-[#269B62]'
                            : serialStatus === 'connecting'
                              ? 'bg-amber-500 animate-pulse'
                              : 'bg-[#888888]'
                        }`}
                      />
                      <span>
                        {serialStatus === 'connected'
                          ? `COM: ${scannerDeviceName || 'Connected'}`
                          : serialStatus === 'connecting'
                            ? 'Connecting Scanner...'
                            : 'COM Disconnected'}
                      </span>
                    </span>
                    {serialStatus === 'connected' ? (
                      <button
                        type="button"
                        onClick={handleDisconnectComScanner}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#EEEEEE] bg-white hover:bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-bold text-[#252525]"
                      >
                        <Unplug className="h-3.5 w-3.5 text-[#D94A43]" />
                        <span>Disconnect COM</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleConnectComScanner}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#F47721] hover:bg-[#E06310] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs"
                      >
                        <Plug className="h-3.5 w-3.5" />
                        <span>Connect QR Scanner</span>
                      </button>
                    )}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800">
                    COM Serial unavailable — use HID Keyboard, Camera, or Image
                  </span>
                )}
              </div>
            </div>

            {serialMessage && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 flex items-center justify-between gap-2">
                <span>{serialMessage}</span>
                <button type="button" onClick={() => setSerialMessage(null)} className="text-amber-700">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-3xl border border-[#EEEEEE] bg-white p-6 shadow-xs space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-[#252525] flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-[#F47721]" />
                    <span>1. Scan Student Store QR</span>
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => (cameraActive ? stopCamera() : startCamera())}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] hover:bg-gray-100 px-3 py-1.5 text-[11px] font-bold text-[#252525]"
                    >
                      {cameraActive ? <CameraOff className="h-3.5 w-3.5 text-[#D94A43]" /> : <Camera className="h-3.5 w-3.5 text-[#F47721]" />}
                      <span>{cameraActive ? 'Stop Camera' : 'Camera'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] hover:bg-gray-100 px-3 py-1.5 text-[11px] font-bold text-[#252525]"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#F47721]" />
                      <span>Upload</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileUpload}
                      className="hidden"
                    />
                  </div>
                </div>

                {cameraActive && (
                  <div className="relative overflow-hidden rounded-2xl border border-[#EEEEEE] bg-black aspect-square max-h-64 mx-auto">
                    <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
                  </div>
                )}

                {cameraError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#D94A43]">
                    {cameraError}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void verifyStoreQrToken(qrInput);
                  }}
                  className="space-y-2.5"
                >
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#666666]">
                    Scanner Input / Paste Store QR Payload
                  </label>
                  <div className="flex gap-2">
                    <input
                      ref={qrInputRef}
                      type="text"
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value)}
                      placeholder="CEV-WST-1..."
                      autoFocus
                      className="flex-1 rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] px-3.5 py-2.5 font-mono text-xs text-[#252525] focus:border-[#F47721] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F47721]/20"
                    />
                    <button
                      type="submit"
                      disabled={verifyingQr || !qrInput.trim()}
                      className="rounded-xl bg-[#F47721] hover:bg-[#E06310] px-4 py-2.5 text-xs font-bold text-white shadow-xs disabled:opacity-50"
                    >
                      {verifyingQr ? 'Checking...' : 'Verify'}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#888888]">
                    Accepts only <strong>Store</strong> QR codes. Friend QR codes are rejected in Store mode.
                  </p>
                </form>

                {verifyError && (
                  <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-[#D94A43] flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                    <span>{verifyError}</span>
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 rounded-3xl border border-[#EEEEEE] bg-white p-6 shadow-xs space-y-5">
                <div className="flex items-center justify-between border-b border-[#EEEEEE] pb-3">
                  <h2 className="text-sm font-black text-[#252525] flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-[#F47721]" />
                    <span>2. Collect Cash &amp; Credit Wallet</span>
                  </h2>
                  {verifiedStudent && (
                    <button
                      type="button"
                      onClick={() => {
                        setVerifiedStudent(null);
                        setRechargeError(null);
                        setRechargeSuccess(null);
                        qrInputRef.current?.focus();
                      }}
                      className="text-xs font-bold text-[#666666] hover:text-[#252525]"
                    >
                      Clear Student
                    </button>
                  )}
                </div>

                {!verifiedStudent ? (
                  <div className="rounded-2xl border border-dashed border-[#EEEEEE] bg-[#FAFAFA] py-14 px-6 text-center space-y-2">
                    <UserCheck className="h-8 w-8 mx-auto text-[#888888]" />
                    <p className="text-sm font-bold text-[#252525]">Waiting for Student Store QR</p>
                    <p className="text-xs text-[#666666] max-w-sm mx-auto">
                      Scan a student&apos;s Store QR code using the BOXP BPS700P scanner or camera to verify identity and unlock cash top-up.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="rounded-2xl border border-[#F47721]/25 bg-[#FFF7F0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-black text-[#252525]">
                            {verifiedStudent.display_name}
                          </span>
                          <span className="rounded-full bg-white border border-[#EEEEEE] px-2 py-0.5 text-[10px] font-bold uppercase text-[#666666]">
                            {verifiedStudent.account_type}
                          </span>
                        </div>
                        <p className="text-xs text-[#666666]">
                          {verifiedStudent.email}
                          {verifiedStudent.phone ? ` · ${verifiedStudent.phone}` : ''}
                        </p>
                      </div>
                      <div className="text-left sm:text-right">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#666666] block">
                          Current Wallet Balance
                        </span>
                        <span className="font-mono text-2xl font-black text-[#252525] tabular-nums">
                          ₹{(verifiedStudent.balance_paise / 100).toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {rechargeSuccess && (
                      <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-xs text-[#269B62] flex items-start gap-2.5">
                        <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <p className="font-bold">
                            Credited ₹{(rechargeSuccess.creditedPaise / 100).toFixed(2)} to {rechargeSuccess.studentName}
                          </p>
                          <p className="text-[11px]">
                            Updated Balance: ₹{(rechargeSuccess.newBalancePaise / 100).toFixed(2)} · Tx: {rechargeSuccess.txId.slice(0, 8)}
                          </p>
                        </div>
                      </div>
                    )}

                    {rechargeError && (
                      <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-[#D94A43] flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 flex-shrink-0" />
                        <span>{rechargeError}</span>
                      </div>
                    )}

                    <div className="space-y-2.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#666666]">
                        Cash Collected (INR)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {AMOUNT_PRESETS_RUPEES.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setAmountRupees(String(preset))}
                            className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                              Number(amountRupees) === preset
                                ? 'border-[#F47721] bg-[#FFF7F0] text-[#F47721]'
                                : 'border-[#EEEEEE] bg-[#FAFAFA] text-[#252525] hover:bg-gray-100'
                            }`}
                          >
                            +₹{preset}
                          </button>
                        ))}
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        step="1"
                        value={amountRupees}
                        onChange={(e) => setAmountRupees(e.target.value)}
                        className="w-full rounded-xl border border-[#EEEEEE] bg-white px-4 py-3 font-mono text-lg font-extrabold text-[#252525] focus:border-[#F47721] focus:outline-none focus:ring-2 focus:ring-[#F47721]/20"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#666666] mb-1.5">
                        Counter Note (Optional)
                      </label>
                      <input
                        type="text"
                        value={cashNote}
                        onChange={(e) => setCashNote(e.target.value)}
                        placeholder="e.g., Cash counter 1"
                        className="w-full rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-[#252525] focus:border-[#F47721] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleConfirmStoreRecharge}
                      disabled={submittingRecharge || parsedAmountPaise < 100 || parsedAmountPaise > 500000}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#F47721] hover:bg-[#E06310] py-3.5 px-6 text-xs font-black uppercase tracking-wider text-white shadow-md shadow-[#F47721]/20 disabled:opacity-50"
                    >
                      {submittingRecharge ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      <span>
                        {submittingRecharge
                          ? 'Crediting Wallet...'
                          : `Cash Collected — Credit ₹${Math.max(0, parsedAmountRupees || 0).toFixed(2)}`}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-3xl border border-[#EEEEEE] bg-white p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EEEEEE] pb-4">
                <div>
                  <h2 className="text-base font-black text-[#252525]">Wallet Recharge Ledger</h2>
                  <p className="text-xs text-[#666666]">Audit store cash credits and online top-ups by IST date</p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="date"
                    value={selectedDate}
                    max={getIstYmd(0)}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded-full border border-[#EEEEEE] bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-semibold text-[#252525] focus:border-[#F47721] focus:outline-none"
                  />
                  <select
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    className="rounded-full border border-[#EEEEEE] bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-semibold text-[#252525] focus:border-[#F47721] focus:outline-none"
                  >
                    <option value="all">All Sources</option>
                    <option value="store_cash">Store Cash</option>
                    <option value="online">Online Top-ups</option>
                  </select>
                  <div className="relative">
                    <Search className="absolute left-3 top-2 h-3.5 w-3.5 text-[#888888]" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Student or payment ID..."
                      className="rounded-full border border-[#EEEEEE] bg-[#FAFAFA] pl-8 pr-3.5 py-1.5 text-xs text-[#252525] focus:border-[#F47721] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={loadHistory}
                    className="inline-flex items-center gap-1 rounded-full border border-[#EEEEEE] bg-white hover:bg-[#FFF7F0] px-3.5 py-1.5 text-xs font-bold text-[#252525]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 text-[#F47721] ${loadingHistory ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {historySummary && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5">
                    <span className="text-[10px] font-bold uppercase text-[#666666]">Entries</span>
                    <p className="mt-1 font-mono text-lg font-black text-[#252525] tabular-nums">
                      {historySummary.total_count}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5">
                    <span className="text-[10px] font-bold uppercase text-[#666666]">Store Cash Collected</span>
                    <p className="mt-1 font-mono text-lg font-black text-[#252525] tabular-nums">
                      ₹{(historySummary.store_cash_paise / 100).toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5">
                    <span className="text-[10px] font-bold uppercase text-[#666666]">Online Top-ups</span>
                    <p className="mt-1 font-mono text-lg font-black text-[#252525] tabular-nums">
                      ₹{(historySummary.online_topup_paise / 100).toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#F47721]/25 bg-[#FFF7F0] p-3.5">
                    <span className="text-[10px] font-bold uppercase text-[#F47721]">Total Credited</span>
                    <p className="mt-1 font-mono text-lg font-black text-[#252525] tabular-nums">
                      ₹{(historySummary.total_recharged_paise / 100).toFixed(2)}
                    </p>
                  </div>
                </div>
              )}

              {loadingHistory ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-[#F47721]" />
                </div>
              ) : historyRows.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#666666]">
                  No wallet recharges matched the selected filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#EEEEEE] text-[10px] font-bold uppercase tracking-wider text-[#666666]">
                        <th className="py-2.5 pr-4">Time (IST)</th>
                        <th className="py-2.5 pr-4">Student</th>
                        <th className="py-2.5 pr-4">Channel</th>
                        <th className="py-2.5 pr-4">Operator / Ref</th>
                        <th className="py-2.5 pr-4 text-right">Amount</th>
                        <th className="py-2.5 text-right">New Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEEEE]">
                      {historyRows.map((row) => (
                        <tr key={row.id} className="hover:bg-[#FAFAFA]">
                          <td className="py-3 pr-4 font-mono text-[11px] text-[#666666] whitespace-nowrap">
                            {new Date(row.created_at).toLocaleTimeString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-3 pr-4">
                            <p className="font-bold text-[#252525]">{row.student_name}</p>
                            <p className="text-[11px] text-[#888888]">{row.student_email}</p>
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase border ${
                                row.source_channel === 'store_cash'
                                  ? 'bg-green-50 text-[#269B62] border-green-200'
                                  : 'bg-orange-50 text-[#F47721] border-orange-200'
                              }`}
                            >
                              {row.source_channel === 'store_cash'
                                ? 'Store Cash'
                                : row.source_channel === 'razorpay_friend'
                                  ? 'Friend Online'
                                  : 'Online'}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-[11px] text-[#666666]">
                            {row.razorpay_payment_id ? (
                              <span className="font-mono">{row.razorpay_payment_id}</span>
                            ) : (
                              <span>{row.actor_name || 'Counter'}{row.note ? ` · ${row.note}` : ''}</span>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-bold text-[#269B62] tabular-nums">
                            +₹{(row.amount_paise / 100).toFixed(2)}
                          </td>
                          <td className="py-3 text-right font-mono font-bold text-[#252525] tabular-nums">
                            ₹{(row.balance_after_paise / 100).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </main>
        <Footer />
      </div>
    </div>
  );
}
