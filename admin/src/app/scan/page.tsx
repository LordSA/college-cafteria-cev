'use client';

import { useState, useEffect, useRef, useCallback, Suspense, type ChangeEvent } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import jsQR from 'jsqr';
import { AdminSidebar } from '../../components/AdminSidebar';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import {
  Camera,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Printer,
  PackageCheck,
  Loader2,
  Flashlight,
  FlashlightOff,
  Image as ImageIcon,
  RotateCcw,
  User,
  Clock,
  ArrowRight,
  Search,
} from 'lucide-react';

interface OrderItem {
  id: string;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

interface VerificationResult {
  order_id: string;
  order_number: string;
  order_stage?: 'ORDER_PLACED' | 'COLLECTED';
  order_status: string;
  payment_status: string;
  payment_method: string;
  total: number;
  subtotal: number;
  paid_at: string | null;
  collected_at: string | null;
  collected_by: string | null;
  qr_verification_token: string;
  qr_consumed_at?: string | null;
  created_at: string;
  is_expired?: boolean;
  customer: {
    id: string;
    display_name: string;
    account_type: string;
  };
  items: OrderItem[];
  is_eligible_for_collection: boolean;
  ineligibility_reason?: string | null;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

function parseToken(raw: string): string {
  const trimmed = raw.trim().replace(/^#/, '');
  if (!trimmed) return '';

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.order_number) return String(parsed.order_number).trim();
      if (parsed.token) return String(parsed.token).trim();
      if (parsed.qr_token) return String(parsed.qr_token).trim();
      if (parsed.qr_verification_token) return String(parsed.qr_verification_token).trim();
      if (parsed.id) return String(parsed.id).trim();
    } catch { }
  }

  if (trimmed.includes('http://') || trimmed.includes('https://') || trimmed.includes('/scan?') || trimmed.includes('/receipt?')) {
    try {
      const match = trimmed.match(/[?&]token=([^&#\s]+)/);
      if (match && match[1]) {
        return decodeURIComponent(match[1]).trim().replace(/^#/, '');
      }
      const idMatch = trimmed.match(/[?&]id=([^&#\s]+)/);
      if (idMatch && idMatch[1]) {
        return decodeURIComponent(idMatch[1]).trim().replace(/^#/, '');
      }
    } catch { }
  }

  const cafMatch = trimmed.match(/CAF-[A-Za-z0-9_-]+/i);
  if (cafMatch) {
    return cafMatch[0].trim();
  }

  return trimmed;
}

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.15);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.15);
  } catch { }
}

function triggerHaptic() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([40, 50, 40]);
    } catch { }
  }
}

function AdminScanContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token');
  const { adminUser, isUnauthorized, loading: authLoading, session, canScanQr, role } = useAdminAuth();

  const [manualToken, setManualToken] = useState(tokenParam || '');
  const [verifying, setVerifying] = useState(false);
  const [invalidPopupMessage, setInvalidPopupMessage] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);

  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [collectSuccess, setCollectSuccess] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastScanTimestamp = useRef<number>(0);
  const isPaused = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasAutoStarted = useRef<boolean>(false);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canScanQr) {
        router.replace(getAdminRoleHomePath(role));
      }
    }
  }, [adminUser, isUnauthorized, canScanQr, role, authLoading, router]);

  const handleVerify = useCallback(async (tokenToVerify: string) => {
    const cleaned = parseToken(tokenToVerify);
    if (!cleaned || !session?.access_token) {
      setInvalidPopupMessage('Invalid QR code detected.');
      return;
    }

    setVerifying(true);
    setInvalidPopupMessage(null);
    setResult(null);
    setCollectError(null);
    setCollectSuccess(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/orders/verify-qr`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ qr_token: cleaned }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Invalid or unrecognized QR code');
      }

      setResult(json.data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'This QR code is invalid or does not belong to an order.';
      setInvalidPopupMessage(msg);
    } finally {
      setVerifying(false);
    }
  }, [session?.access_token]);

  const stopCamera = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const onCodeDetected = useCallback((rawCode: string) => {
    const now = Date.now();
    if (now - lastScanTimestamp.current < 2000) return;
    lastScanTimestamp.current = now;

    const walletMatch = rawCode.trim().match(/CEV-W(?:LT|ST|FR)-1\.[0-9a-f-]+(?:\.\d+)?\.[0-9a-f]+/i);
    if (walletMatch) {
      stopCamera();
      if (role === 'admin' || role === 'developer' || role === 'recharge') {
        router.push(`/recharge?token=${encodeURIComponent(walletMatch[0])}`);
      } else {
        setInvalidPopupMessage('Wallet QR detected. Please open Recharge Mode with a Recharge, Admin, or Developer account.');
      }
      return;
    }

    const token = parseToken(rawCode);
    playScanBeep();
    triggerHaptic();

    isPaused.current = true;

    if (!token) {
      setInvalidPopupMessage('Invalid QR code detected.');
      return;
    }

    setManualToken(token);
    handleVerify(token);
  }, [handleVerify, role, router, stopCamera]);

  const scanFrame = useCallback(() => {
    if (!cameraActive || isPaused.current || !videoRef.current) return;

    const video = videoRef.current;
    if (video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas');
      }
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      if (ctx) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          try {
            const detector = new (window as unknown as { BarcodeDetector: new (opts: { formats: string[] }) => { detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector({ formats: ['qr_code'] });
            detector.detect(video).then((barcodes) => {
              const first = barcodes?.[0];
              if (first?.rawValue) {
                onCodeDetected(first.rawValue);
              }
            }).catch(() => { });
          } catch { }
        }

        try {
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          });

          if (code && code.data) {
            onCodeDetected(code.data);
            return;
          }
        } catch { }
      }
    }

    animFrameRef.current = requestAnimationFrame(scanFrame);
  }, [cameraActive, onCodeDetected]);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    isPaused.current = false;

    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported by your browser environment');
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      if (track) {
        try {
          const capabilities = (track.getCapabilities?.() || {}) as { torch?: boolean };
          setTorchSupported(Boolean(capabilities.torch));
        } catch { }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setCameraActive(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not access device camera';
      setCameraError(msg);
      setCameraActive(false);
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!authLoading && adminUser && !isUnauthorized && canScanQr) {
      if (tokenParam) {
        handleVerify(tokenParam);
      } else if (!hasAutoStarted.current) {
        hasAutoStarted.current = true;
        startCamera();
      }
    }
  }, [authLoading, adminUser, isUnauthorized, canScanQr, tokenParam, handleVerify, startCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (cameraActive && !isPaused.current && !result && !invalidPopupMessage) {
      animFrameRef.current = requestAnimationFrame(scanFrame);
    }
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [cameraActive, scanFrame, result, invalidPopupMessage]);

  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (track) {
      try {
        const nextTorch = !torchOn;
        await (track as unknown as { applyConstraints: (c: unknown) => Promise<void> }).applyConstraints({
          advanced: [{ torch: nextTorch }],
        });
        setTorchOn(nextTorch);
      } catch { }
    }
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setInvalidPopupMessage(null);
    setCameraError(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(img, 0, 0);

        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          try {
            const detector = new (window as unknown as { BarcodeDetector: new (opts: { formats: string[] }) => { detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector({ formats: ['qr_code'] });
            detector.detect(img).then((barcodes) => {
              const first = barcodes?.[0];
              if (first?.rawValue) {
                onCodeDetected(first.rawValue);
              }
            }).catch(() => { });
          } catch { }
        }

        try {
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          });

          if (code && code.data) {
            onCodeDetected(code.data);
            return;
          }
        } catch { }

        setInvalidPopupMessage('No valid QR code was detected in the selected image.');
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);

    e.target.value = '';
  };

  const resetForNextScan = () => {
    setResult(null);
    setInvalidPopupMessage(null);
    setCollectSuccess(null);
    setCollectError(null);
    setManualToken('');
    isPaused.current = false;
    if (cameraActive) {
      animFrameRef.current = requestAnimationFrame(scanFrame);
    } else {
      startCamera();
    }
  };

  const handleCollect = async () => {
    if (!result || !session?.access_token) return;

    setCollecting(true);
    setCollectError(null);
    setCollectSuccess(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/orders/${result.order_id}/collect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ qr_token: result.qr_verification_token }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to complete order collection');
      }

      setCollectSuccess(`Order #${result.order_number} marked as COLLECTED. Meal dispatched to customer.`);
      setResult((prev) =>
        prev
          ? {
            ...prev,
            order_stage: 'COLLECTED',
            order_status: 'COLLECTED',
            collected_at: new Date().toISOString(),
            is_eligible_for_collection: false,
          }
          : null
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to finalize meal collection';
      setCollectError(msg);
    } finally {
      setCollecting(false);
    }
  };

  const stage = result?.order_stage || (result?.order_status === 'COLLECTED' || result?.order_status === 'completed' ? 'COLLECTED' : 'ORDER_PLACED');
  const isCompleted = Boolean(result && (stage === 'COLLECTED' || result.qr_consumed_at));
  const isExpired = Boolean(
    result &&
    !isCompleted &&
    (Boolean(result.is_expired) ||
      result.ineligibility_reason?.toLowerCase().includes('expired'))
  );

  if (authLoading || !adminUser || isUnauthorized || !canScanQr) {
    return <AdminPageSkeleton variant="scanner" />;
  }

  return (
    <div className="min-h-screen bg-[#fafaf9] text-[#252525] flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-6 pb-24 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-xl space-y-5 admin-page-enter">
            <div className="flex items-center justify-between gap-3 border-b border-[#EEEEEE] pb-4">
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#252525]">
                  Scan Token
                </h1>
                <p className="text-xs text-[#666666] mt-0.5">
                  Scan customer QR
                </p>
              </div>

              {result && (
                <button
                  type="button"
                  onClick={resetForNextScan}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F47721] hover:bg-[#E06310] px-4 py-2 text-xs font-bold text-white shadow-sm shadow-[#F47721]/20 transition active:scale-95 shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Scan Next</span>
                </button>
              )}
            </div>

            {!result && (
              <div className="space-y-4">
                <div className="relative aspect-square max-w-sm mx-auto w-full overflow-hidden rounded-3xl bg-[#0e0f13] border border-[#EEEEEE] shadow-lg flex items-center justify-center">
                  <video
                    ref={videoRef}
                    className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                    playsInline
                    muted
                  />

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />

                  <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-2">
                    {cameraActive && torchSupported && (
                      <button
                        type="button"
                        onClick={toggleTorch}
                        className={`flex h-9 w-9 items-center justify-center rounded-full backdrop-blur-md border transition active:scale-95 ${torchOn
                          ? 'bg-amber-400 border-amber-300 text-stone-900'
                          : 'bg-black/55 border-white/20 text-white hover:bg-black/75'
                          }`}
                        title="Toggle Flashlight"
                      >
                        {torchOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex h-9 items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/20 px-3 text-xs font-bold text-white hover:bg-black/75 transition active:scale-95"
                      title="Upload QR Image"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Upload</span>
                    </button>
                  </div>

                  {cameraActive && (
                    <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
                      <div className="relative w-52 h-52 sm:w-56 sm:h-56 rounded-3xl border border-white/30 shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]">
                        <span className="absolute -top-1 -left-1 w-7 h-7 border-t-4 border-l-4 border-[#F47721] rounded-tl-2xl" />
                        <span className="absolute -top-1 -right-1 w-7 h-7 border-t-4 border-r-4 border-[#F47721] rounded-tr-2xl" />
                        <span className="absolute -bottom-1 -left-1 w-7 h-7 border-b-4 border-l-4 border-[#F47721] rounded-bl-2xl" />
                        <span className="absolute -bottom-1 -right-1 w-7 h-7 border-b-4 border-r-4 border-[#F47721] rounded-br-2xl" />

                        <div className="absolute inset-x-3 h-0.5 bg-gradient-to-r from-transparent via-[#F47721] to-transparent shadow-[0_0_12px_#F47721] animate-scanner-laser" />
                      </div>

                      <p className="mt-5 text-[11px] font-semibold text-white/95 bg-black/60 px-3.5 py-1 rounded-full backdrop-blur-md border border-white/10">
                        {verifying ? 'Verifying QR pass...' : 'Align pickup QR inside frame'}
                      </p>
                    </div>
                  )}

                  {!cameraActive && (
                    <div className="text-center p-6 space-y-3 z-10">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-stone-300">
                        {cameraError ? <AlertCircle className="h-6 w-6 text-rose-400" /> : <Loader2 className="h-6 w-6 animate-spin text-[#F47721]" />}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white">
                          {cameraError ? 'Camera Unavailable' : 'Starting Camera...'}
                        </p>
                        {cameraError && (
                          <p className="text-[11px] text-stone-400 mt-1 max-w-xs mx-auto leading-relaxed">
                            {cameraError}
                          </p>
                        )}
                      </div>
                      {cameraError && (
                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={startCamera}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#F47721] px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-[#E06310] transition active:scale-95"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            <span>Retry Camera</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/20 transition active:scale-95"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>Upload QR</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!manualToken.trim()) return;
                    handleVerify(manualToken);
                  }}
                  className="rounded-full border border-[#EEEEEE] bg-white p-1.5 shadow-xs flex items-center gap-2"
                >
                  <Search className="h-4 w-4 text-[#888888] ml-3 shrink-0" />
                  <input
                    type="text"
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="Enter order ID (e.g. CAF-261230-A1B2)"
                    className="flex-1 min-w-0 bg-transparent py-2 font-mono text-xs text-[#252525] placeholder:text-stone-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={verifying || !manualToken.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F47721] hover:bg-[#E06310] px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition active:scale-95 shrink-0"
                  >
                    {verifying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{verifying ? 'Checking' : 'Verify'}</span>
                  </button>
                </form>
              </div>
            )}

            {result && (
              <div className="rounded-3xl border border-[#EEEEEE] bg-white p-5 sm:p-6 shadow-sm space-y-5 admin-modal-enter">
                <div className="flex items-start justify-between border-b border-[#EEEEEE] pb-4 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xl sm:text-2xl font-black text-[#F47721]">
                        #{result.order_number}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${isCompleted
                          ? 'bg-emerald-50 text-[#269B62] border-emerald-200'
                          : isExpired
                            ? 'bg-rose-50 text-[#D94A43] border-rose-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                      >
                        {isCompleted ? 'Order Completed' : isExpired ? 'Expired' : 'Ready'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap text-xs text-stone-600">
                      <span className="flex items-center gap-1 font-semibold text-stone-900">
                        <User className="h-3.5 w-3.5 text-[#F47721]" />
                        {result.customer.display_name}
                      </span>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold uppercase text-stone-600">
                        {result.customer.account_type === 'staff_t' ? 'Teacher' : result.customer.account_type}
                      </span>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                        {result.payment_status === 'paid' ? 'Paid' : result.payment_method === 'pay_later' ? 'Pay Later' : result.payment_status}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] text-stone-400">
                        <Clock className="h-3 w-3" />
                        {new Date(result.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">
                      Total
                    </span>
                    <p className="font-mono text-xl sm:text-2xl font-black text-stone-900 tabular-nums">
                      ₹{(result.total / 100).toFixed(2)}
                    </p>
                  </div>
                </div>

                {collectSuccess && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-[#269B62] flex items-center gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-[#269B62] flex-shrink-0" />
                    <span className="font-bold">{collectSuccess}</span>
                  </div>
                )}

                {collectError && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-[#D94A43] flex items-center gap-2">
                    <AlertCircle className="h-5 w-5 text-[#D94A43] flex-shrink-0" />
                    <span>{collectError}</span>
                  </div>
                )}

                {isCompleted && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-[#269B62] flex items-center gap-3">
                    <CheckCircle2 className="h-5 w-5 text-[#269B62] flex-shrink-0" />
                    <div>
                      <p className="font-black">Order Completed</p>
                      <p className="text-[11px] text-[#269B62]/85 mt-0.5">
                        Collected{result.collected_at ? ` at ${new Date(result.collected_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}` : ''}. QR pass is no longer active.
                      </p>
                    </div>
                  </div>
                )}

                {isExpired && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-[#D94A43] flex items-center gap-3">
                    <XCircle className="h-5 w-5 text-[#D94A43] flex-shrink-0" />
                    <div>
                      <p className="font-black">Expired</p>
                      <p className="text-[11px] text-[#D94A43]/85 mt-0.5">
                        {result.ineligibility_reason || 'This pickup pass has expired.'}
                      </p>
                    </div>
                  </div>
                )}

                {!isCompleted && !isExpired && result.payment_status !== 'paid' && result.payment_method !== 'pay_later' && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-[#D94A43] flex items-center gap-2.5">
                    <AlertCircle className="h-5 w-5 text-[#D94A43] flex-shrink-0" />
                    <span>Payment status is {result.payment_status}. Order cannot be collected.</span>
                  </div>
                )}

                {!isCompleted && !isExpired && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Items ({result.items.length})
                    </h3>
                    <div className="divide-y divide-[#EEEEEE] rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] overflow-hidden">
                      {result.items.map((item) => (
                        <div key={item.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-xs font-bold text-[#F47721] shrink-0">
                              {item.quantity}×
                            </span>
                            <span className="text-xs font-semibold text-[#252525] truncate">
                              {item.item_name}
                            </span>
                          </div>
                          <span className="font-mono text-xs font-bold text-[#252525] tabular-nums shrink-0">
                            ₹{(item.line_total / 100).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
                  {!isCompleted && !isExpired && result.is_eligible_for_collection && (
                    <button
                      type="button"
                      onClick={handleCollect}
                      disabled={collecting}
                      className="w-full sm:flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-full bg-[#269B62] hover:bg-[#1f8050] px-5 py-3 text-xs font-bold text-white shadow-md shadow-[#269B62]/20 transition disabled:opacity-50 active:scale-95"
                    >
                      {collecting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Completing...</span>
                        </>
                      ) : (
                        <>
                          <PackageCheck className="h-4 w-4" />
                          <span>Mark Collected</span>
                        </>
                      )}
                    </button>
                  )}

                  <Link
                    href={`/orders/receipt/?id=${result.order_id}`}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full border border-stone-200 bg-white hover:bg-stone-50 px-5 py-2.5 text-xs font-bold text-[#252525] transition active:scale-95"
                  >
                    <Printer className="h-4 w-4 text-stone-500" />
                    <span>Receipt</span>
                  </Link>

                  <button
                    type="button"
                    onClick={resetForNextScan}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full border border-[#F47721]/30 bg-[#FFF7F0] hover:bg-orange-100/60 px-5 py-2.5 text-xs font-bold text-[#F47721] transition active:scale-95"
                  >
                    <span>Next</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {invalidPopupMessage && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 admin-backdrop-enter"
          onClick={(e) => {
            if (e.target === e.currentTarget) resetForNextScan();
          }}
        >
          <div className="w-full max-w-sm rounded-3xl border border-[#EEEEEE] bg-white p-6 shadow-2xl text-center space-y-4 admin-modal-enter">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-[#D94A43]">
              <XCircle className="h-8 w-8" />
            </div>
            <div>
              <h3 className="text-lg font-black text-[#252525]">Invalid QR Code</h3>
              <p className="text-xs text-[#666666] mt-1.5 leading-relaxed">
                {invalidPopupMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={resetForNextScan}
              className="w-full min-h-[44px] rounded-full bg-[#F47721] hover:bg-[#E06310] py-2.5 text-xs font-black text-white shadow-md shadow-[#F47721]/20 transition active:scale-95"
            >
              Scan Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminScanPage() {
  return (
    <Suspense fallback={<AdminPageSkeleton variant="scanner" />}>
      <AdminScanContent />
    </Suspense>
  );
}
