'use client';

import { useState, useEffect, useRef, useCallback, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import jsQR from 'jsqr';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { AdminSidebar } from '../../components/AdminSidebar';
import {
  ShieldAlert,
  Loader2,
  LogOut,
  RefreshCw,
  ArrowRight,
  QrCode,
  Camera,
  SwitchCamera,
  Image as ImageIcon,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  PackageCheck,
  RotateCcw,
  ReceiptText,
  Boxes,
} from 'lucide-react';

interface OrderItem {
  id: string;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

interface StaffOrder {
  id: string;
  order_number: string;
  order_stage?: 'ORDER_PLACED' | 'COLLECTED';
  order_status: string;
  payment_status: string;
  payment_method?: string;
  total: number;
  customer_name?: string;
  customer_account_type?: string;
  created_at: string;
  items: OrderItem[];
}

interface StaffInventoryItem {
  id: string;
  name: string;
  price: number;
  category_name?: string;
  is_available: boolean;
  track_inventory: boolean;
  stock_quantity: number;
  low_stock_threshold: number;
  is_low_stock: boolean;
}

interface VerificationResult {
  order_id: string;
  order_number: string;
  order_stage?: 'ORDER_PLACED' | 'COLLECTED';
  order_status: string;
  payment_status: string;
  payment_method: string;
  total: number;
  qr_verification_token: string;
  created_at: string;
  customer: {
    id: string;
    display_name: string;
    account_type: string;
  };
  items: OrderItem[];
  is_eligible_for_collection: boolean;
  ineligibility_reason?: string | null;
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787').replace(/\/+$/, '');

function getIstDateString(dateInput: string | Date): string {
  return new Date(dateInput).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function parseToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.token) return String(parsed.token).trim();
      if (parsed.qr_token) return String(parsed.qr_token).trim();
      if (parsed.qr_verification_token) return String(parsed.qr_verification_token).trim();
    } catch {}
  }

  if (trimmed.includes('http://') || trimmed.includes('https://') || trimmed.includes('/scan?') || trimmed.includes('/receipt?')) {
    try {
      const match = trimmed.match(/[?&]token=([^&#\s]+)/);
      if (match && match[1]) {
        return decodeURIComponent(match[1]).trim();
      }
      const idMatch = trimmed.match(/[?&]id=([^&#\s]+)/);
      if (idMatch && idMatch[1]) {
        return decodeURIComponent(idMatch[1]).trim();
      }
    } catch {}
  }

  const cafMatch = trimmed.match(/CAF-QR-[A-Za-z0-9_-]+/i);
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
  } catch {}
}

function triggerHaptic() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([40, 50, 40]);
    } catch {}
  }
}

export default function StaffHomePage() {
  const router = useRouter();
  const { adminUser, adminProfile, isUnauthorized, loading: authLoading, session, role, signOut } = useAdminAuth();

  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [inventoryItems, setInventoryItems] = useState<StaffInventoryItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  const [manualToken, setManualToken] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<VerificationResult | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [collectSuccess, setCollectSuccess] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastScanTimestamp = useRef<number>(0);
  const isPaused = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!authLoading && !adminUser) {
      router.push('/login');
    }
  }, [authLoading, adminUser, router]);

  const fetchStaffData = useCallback(async () => {
    if (!session?.access_token || role !== 'staff') return;
    setDataLoading(true);
    try {
      const headers = { Authorization: `Bearer ${session.access_token}` };
      const [ordersRes, invRes] = await Promise.allSettled([
        fetch(`${API_BASE_URL}/api/v1/admin/orders?limit=50&t=${Date.now()}`, { headers, cache: 'no-store' }),
        fetch(`${API_BASE_URL}/api/v1/admin/inventory?t=${Date.now()}`, { headers, cache: 'no-store' }),
      ]);

      if (ordersRes.status === 'fulfilled' && ordersRes.value.ok) {
        const json = await ordersRes.value.json();
        const rawOrders: StaffOrder[] = Array.isArray(json.data) ? json.data : (json.data?.orders || []);
        const todayIst = getIstDateString(new Date());
        const todaysOrders = rawOrders.filter((o) => getIstDateString(o.created_at) === todayIst);
        setOrders(todaysOrders);
      }

      if (invRes.status === 'fulfilled' && invRes.value.ok) {
        const json = await invRes.value.json();
        const rawItems: StaffInventoryItem[] = Array.isArray(json.data) ? json.data : (json.data?.inventory || []);
        const sorted = [...rawItems].sort((a, b) => {
          if (a.track_inventory !== b.track_inventory) return a.track_inventory ? -1 : 1;
          if (a.is_low_stock !== b.is_low_stock) return a.is_low_stock ? -1 : 1;
          return a.stock_quantity - b.stock_quantity;
        });
        setInventoryItems(sorted);
      }
    } catch {
    } finally {
      setDataLoading(false);
    }
  }, [session?.access_token, role]);

  useEffect(() => {
    if (!authLoading && adminUser && !isUnauthorized && role === 'staff') {
      fetchStaffData();
    }
  }, [authLoading, adminUser, isUnauthorized, role, fetchStaffData]);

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
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleVerify = useCallback(async (tokenToVerify: string) => {
    const cleaned = parseToken(tokenToVerify);
    if (!cleaned || !session?.access_token) return;

    setVerifying(true);
    setScanError(null);
    setScanResult(null);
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
        throw new Error(json.error?.message || 'Invalid or unrecognized QR token');
      }

      setScanResult(json.data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error validating verification token';
      setScanError(msg);
    } finally {
      setVerifying(false);
    }
  }, [session?.access_token]);

  const onCodeDetected = useCallback((rawCode: string) => {
    const now = Date.now();
    if (now - lastScanTimestamp.current < 2000) return;
    lastScanTimestamp.current = now;

    const token = parseToken(rawCode);
    if (!token) return;

    playScanBeep();
    triggerHaptic();

    isPaused.current = true;
    setManualToken(token);
    stopCamera();
    handleVerify(token);
  }, [handleVerify, stopCamera]);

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
            }).catch(() => {});
          } catch {}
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
        } catch {}
      }
    }

    animFrameRef.current = requestAnimationFrame(scanFrame);
  }, [cameraActive, onCodeDetected]);

  const startCamera = useCallback(async (facing: 'environment' | 'user' = facingMode) => {
    stopCamera();
    setCameraError(null);
    setScanError(null);
    isPaused.current = false;

    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported by your browser environment');
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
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
  }, [facingMode, stopCamera]);

  useEffect(() => {
    if (cameraActive && !isPaused.current) {
      animFrameRef.current = requestAnimationFrame(scanFrame);
    }
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [cameraActive, scanFrame]);

  const switchCamera = async () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    await startCamera(nextFacing);
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setScanError(null);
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
            }).catch(() => {});
          } catch {}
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
        } catch {}

        setScanError('No QR code detected in the selected image.');
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCollectOrder = async () => {
    if (!scanResult || !session?.access_token) return;
    setCollecting(true);
    setCollectError(null);
    setCollectSuccess(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/orders/${scanResult.order_id}/collect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ qr_token: scanResult.qr_verification_token }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to mark order as collected');
      }

      setCollectSuccess(`Order #${scanResult.order_number} marked as Collected.`);
      setScanResult((prev) =>
        prev
          ? {
              ...prev,
              order_stage: 'COLLECTED',
              order_status: 'COLLECTED',
              is_eligible_for_collection: false,
              ineligibility_reason: 'Order already collected',
            }
          : null
      );
      fetchStaffData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error collecting order';
      setCollectError(msg);
    } finally {
      setCollecting(false);
    }
  };

  const resetScanner = () => {
    setScanResult(null);
    setScanError(null);
    setCollectError(null);
    setCollectSuccess(null);
    setManualToken('');
    isPaused.current = false;
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    handleVerify(manualToken);
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    stopCamera();
    await signOut();
    router.push('/login');
  };

  const getOrderStage = (order: StaffOrder): 'ORDER_PLACED' | 'COLLECTED' => {
    if (order.order_status === 'completed' || order.order_status === 'COLLECTED' || order.order_stage === 'COLLECTED') {
      return 'COLLECTED';
    }
    return 'ORDER_PLACED';
  };

  if (authLoading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-white text-[#252525]">
        <div className="flex flex-col items-center gap-3 text-[#666666]">
          <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
          <p className="text-xs font-semibold tracking-wider text-[#666666]">
            Verifying staff access...
          </p>
        </div>
      </main>
    );
  }

  if (isUnauthorized || !adminUser || role !== 'staff') {
    return (
      <main className="min-h-screen flex items-center justify-center bg-white p-4">
        <div className="w-full max-w-sm rounded-3xl border border-[#EEEEEE] bg-white p-7 shadow-xl space-y-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-[#D94A43]">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#252525]">Access Restricted</h2>
            <p className="text-xs text-[#666666] mt-1.5 leading-relaxed">
              This page is exclusively accessible to Staff users.
            </p>
          </div>
          <div className="pt-2">
            <Link
              href={adminUser && !isUnauthorized ? '/' : '/login'}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#F47721] hover:bg-[#E06310] px-5 py-3 text-xs font-black text-white shadow-md shadow-[#F47721]/20 transition active:scale-95"
            >
              <span>{adminUser && !isUnauthorized ? 'Go to Dashboard' : 'Sign In'}</span>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const placedTodayCount = orders.filter((o) => getOrderStage(o) === 'ORDER_PLACED').length;
  const collectedTodayCount = orders.filter((o) => getOrderStage(o) === 'COLLECTED').length;
  const visibleOrders = orders.slice(0, 5);
  const visibleInventory = inventoryItems.slice(0, 4);

  return (
    <div className="min-h-screen bg-white text-[#252525] flex flex-col md:flex-row select-none">
      <AdminSidebar />

      <div className="flex-1 p-5 pb-24 sm:p-7 md:pb-7 lg:p-9 grid grid-cols-1 xl:grid-cols-12 gap-7 overflow-x-hidden min-w-0">
        <header className="xl:col-span-12 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EEEEEE] pb-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFF7F0] border border-[#F47721]/25 shadow-xs">
              <img src="/logo/logo_clr.svg" alt="Cafeteria Logo" className="h-7 w-7 object-contain" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl lg:text-3xl font-black tracking-tight text-[#252525]">
                  Home
                </h1>
                <span className="rounded-full bg-green-50 border border-green-200 px-2.5 py-0.5 text-[10px] font-bold text-[#269B62] uppercase tracking-wider">
                  STAFF
                </span>
              </div>
              <p className="text-xs text-[#666666] mt-0.5">
                Welcome back, {adminProfile?.display_name || adminUser.email?.split('@')[0]}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={fetchStaffData}
              disabled={dataLoading}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#EEEEEE] bg-white hover:bg-[#FFF7F0] px-3.5 py-2 text-xs font-bold text-[#252525] hover:text-[#F47721] transition shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#F47721] ${dataLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-[#D94A43] px-4 py-2 text-xs font-bold text-[#D94A43] hover:text-white transition shadow-xs active:scale-95 disabled:opacity-50"
            >
              {signingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="xl:col-span-8 space-y-6">
          <div className="rounded-2xl bg-gradient-to-br from-[#FFF7F0] via-white to-white border-2 border-[#F47721]/30 p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F47721]/15 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F47721] text-white shadow-sm shadow-[#F47721]/25">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#252525] tracking-wide">
                    QR Order Scanner
                  </h2>
                  <p className="text-[11px] text-[#666666]">
                    Scan pickup QR pass or enter order token to verify &amp; dispatch
                  </p>
                </div>
              </div>

              <Link
                href="/scan"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F47721] hover:underline self-start sm:self-auto"
              >
                <span>Open Full Scanner</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <QrCode className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#888888]" />
                <input
                  type="text"
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  placeholder="Enter or scan QR token (e.g. CAF-QR-...)"
                  className="w-full rounded-xl border border-[#EEEEEE] hover:border-gray-300 bg-white pl-10 pr-4 py-2.5 text-xs font-mono text-[#252525] placeholder:text-[#888888] focus:border-[#F47721] focus:outline-none focus:ring-2 focus:ring-[#F47721]/20 transition-all"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={verifying || !manualToken.trim()}
                  className="min-h-[40px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F47721] hover:bg-[#E06310] px-5 py-2 text-xs font-black text-white shadow-sm shadow-[#F47721]/20 disabled:opacity-50 transition active:scale-95"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <span>Verify Token</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => (cameraActive ? stopCamera() : startCamera())}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold border transition active:scale-95 ${
                    cameraActive
                      ? 'bg-[#D94A43] border-[#D94A43] text-white'
                      : 'bg-white border-[#EEEEEE] text-[#252525] hover:border-[#F47721] hover:text-[#F47721]'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>{cameraActive ? 'Stop' : 'Camera'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload QR Image"
                  className="min-h-[40px] inline-flex items-center justify-center rounded-xl border border-[#EEEEEE] bg-white hover:border-[#F47721] px-3 py-2 text-xs font-bold text-[#666666] hover:text-[#F47721] transition active:scale-95"
                >
                  <ImageIcon className="h-4 w-4" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </div>
            </form>

            {cameraError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-[#D94A43] flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{cameraError}</span>
              </div>
            )}

            <div className={cameraActive ? 'relative rounded-2xl overflow-hidden bg-stone-900 border border-[#EEEEEE] aspect-video max-h-64 w-full' : 'hidden'}>
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-44 w-44 rounded-2xl border-2 border-[#F47721]/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
                  <div className="absolute left-2 right-2 h-0.5 bg-[#F47721] shadow-[0_0_12px_#F47721] animate-scanner-laser" />
                </div>
              </div>
              <div className="absolute bottom-3 right-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={switchCamera}
                  className="rounded-full bg-black/60 backdrop-blur-md border border-white/20 p-2 text-white hover:bg-black/80 transition"
                  title="Switch Camera"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
              </div>
            </div>

            {scanError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-[#D94A43] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <XCircle className="h-4 w-4 flex-shrink-0" />
                  <span className="font-semibold">{scanError}</span>
                </div>
                <button type="button" onClick={resetScanner} className="text-[11px] font-bold underline">
                  Clear
                </button>
              </div>
            )}

            {collectSuccess && (
              <div className="rounded-xl border border-green-200 bg-green-50 p-3.5 text-xs text-[#269B62] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                  <span className="font-bold">{collectSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={resetScanner}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-green-200 px-3 py-1 text-[11px] font-bold text-[#269B62]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Scan Next</span>
                </button>
              </div>
            )}

            {scanResult && (
              <div className="rounded-2xl border border-[#EEEEEE] bg-white p-4 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEEEEE] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-black text-[#F47721]">
                        #{scanResult.order_number}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                          scanResult.order_stage === 'COLLECTED'
                            ? 'bg-green-50 border-green-200 text-[#269B62]'
                            : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}
                      >
                        {scanResult.order_stage === 'COLLECTED' ? 'Collected' : 'Order Placed'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#666666] mt-0.5">
                      Customer: <strong className="text-[#252525]">{scanResult.customer.display_name}</strong>
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="font-mono text-sm font-black text-[#252525]">
                      ₹{(scanResult.total / 100).toFixed(2)}
                    </span>
                    <div className="text-[10px] font-bold uppercase text-[#888888]">
                      {scanResult.payment_method.replace('_', ' ')}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {scanResult.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs bg-[#FAFAFA] rounded-lg px-3 py-1.5 border border-[#EEEEEE]">
                      <span className="font-semibold text-[#252525]">
                        {item.quantity}x {item.item_name}
                      </span>
                      <span className="font-mono text-[11px] text-[#666666]">
                        ₹{(item.line_total / 100).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                {collectError && (
                  <p className="text-xs font-semibold text-[#D94A43]">{collectError}</p>
                )}

                {scanResult.is_eligible_for_collection ? (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCollectOrder}
                      disabled={collecting}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#269B62] hover:bg-emerald-700 px-4 py-2 text-xs font-black text-white shadow-sm disabled:opacity-50 transition active:scale-95"
                    >
                      {collecting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <PackageCheck className="h-4 w-4" />
                      )}
                      <span>{collecting ? 'Dispatching...' : 'Dispatch Meal (Mark Collected)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={resetScanner}
                      className="min-h-[42px] rounded-xl border border-[#EEEEEE] bg-white px-4 py-2 text-xs font-bold text-[#666666] hover:text-[#252525] transition"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <span className="font-semibold text-amber-700">
                      {scanResult.ineligibility_reason || 'Order cannot be collected'}
                    </span>
                    <button
                      type="button"
                      onClick={resetScanner}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#EEEEEE] bg-[#FAFAFA] px-3 py-1.5 text-[11px] font-bold text-[#252525]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white border border-[#EEEEEE] p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEEEEE] pb-4">
              <div>
                <h2 className="text-sm font-bold text-[#252525] tracking-wide">
                  Today&apos;s Order List
                </h2>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    Placed: {placedTodayCount}
                  </span>
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    Collected: {collectedTodayCount}
                  </span>
                  <span className="rounded-full bg-[#FAFAFA] border border-[#EEEEEE] px-2.5 py-0.5 text-[11px] font-bold text-[#666666]">
                    Total Today: {orders.length}
                  </span>
                </div>
              </div>

              <Link
                href="/orders"
                className="text-[11px] font-bold text-[#F47721] hover:underline flex items-center gap-0.5 self-start sm:self-auto"
              >
                <span>View More</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {dataLoading && orders.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#666666]">
                <Loader2 className="h-6 w-6 animate-spin text-[#F47721]" />
                <p className="text-xs font-semibold">Loading today&apos;s orders...</p>
              </div>
            ) : visibleOrders.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-[#FAFAFA] border border-dashed border-[#EEEEEE] space-y-1.5">
                <ReceiptText className="h-6 w-6 text-[#888888] mx-auto" />
                <p className="text-xs font-semibold text-[#666666]">No orders placed today yet.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-[#252525]">
                    <thead className="bg-[#FAFAFA] uppercase text-[10px] tracking-wider text-[#666666] border-b border-[#EEEEEE]">
                      <tr>
                        <th className="px-4 py-2.5 font-bold">Order #</th>
                        <th className="px-3 py-2.5 font-bold">Customer</th>
                        <th className="px-3 py-2.5 font-bold">Items</th>
                        <th className="px-3 py-2.5 font-bold">Time</th>
                        <th className="px-3 py-2.5 font-bold">Total (₹)</th>
                        <th className="px-4 py-2.5 font-bold text-right">Stage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEEEE] font-medium">
                      {visibleOrders.map((order) => {
                        const stage = getOrderStage(order);
                        const itemSummary =
                          order.items.length > 0
                            ? order.items.map((i) => `${i.quantity}x ${i.item_name}`).join(', ')
                            : 'Order items';
                        return (
                          <tr key={order.id} className="hover:bg-[#FFF7F0]/30 transition-colors">
                            <td className="px-4 py-3 font-mono font-bold text-[#F47721]">
                              #{order.order_number}
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-bold text-[#252525]">
                                {order.customer_name || 'Customer'}
                              </div>
                              {order.customer_account_type === 'staff_t' && (
                                <span className="text-[9px] font-bold text-[#F47721]">Faculty</span>
                              )}
                            </td>
                            <td className="px-3 py-3 max-w-[200px] truncate text-[11px] text-[#666666]" title={itemSummary}>
                              {itemSummary}
                            </td>
                            <td className="px-3 py-3 text-[11px] text-[#666666] whitespace-nowrap">
                              {new Date(order.created_at).toLocaleTimeString('en-IN', {
                                timeZone: 'Asia/Kolkata',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="px-3 py-3 font-mono font-black text-sm text-[#252525] tabular-nums">
                              ₹{(order.total / 100).toFixed(2)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {stage === 'COLLECTED' ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-green-50 border border-green-200 px-2.5 py-0.5 text-[10px] font-bold text-[#269B62]">
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Collected</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">
                                  <Clock className="h-3 w-3" />
                                  <span>Order Placed</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="sm:hidden space-y-2.5">
                  {visibleOrders.map((order) => {
                    const stage = getOrderStage(order);
                    const itemSummary =
                      order.items.length > 0
                        ? order.items.map((i) => `${i.quantity}x ${i.item_name}`).join(', ')
                        : 'Order items';
                    return (
                      <div
                        key={order.id}
                        className="rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] p-3 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-mono font-bold text-[#F47721]">#{order.order_number}</div>
                            <div className="font-bold text-[#252525] mt-0.5">
                              {order.customer_name || 'Customer'}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono font-black text-sm text-[#252525]">
                              ₹{(order.total / 100).toFixed(2)}
                            </div>
                            <div className="text-[10px] text-[#888888]">
                              {new Date(order.created_at).toLocaleTimeString('en-IN', {
                                timeZone: 'Asia/Kolkata',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                        </div>
                        <p className="text-[11px] text-[#666666] truncate">{itemSummary}</p>
                        <div className="flex items-center justify-between pt-1 border-t border-[#EEEEEE]">
                          <span className="text-[10px] text-[#666666]">Stage:</span>
                          {stage === 'COLLECTED' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-green-50 border border-green-200 px-2 py-0.5 text-[10px] font-bold text-[#269B62]">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Collected</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                              <Clock className="h-3 w-3" />
                              <span>Order Placed</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </main>

        <aside className="xl:col-span-4 space-y-6">
          <div className="rounded-2xl bg-white border border-[#EEEEEE] p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-[#EEEEEE] pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 border border-amber-200/70">
                  <Boxes className="h-4 w-4 text-[#F47721]" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-[#252525] tracking-wide">Inventory Stocks</h3>
                  <p className="text-[10px] text-[#888888]">Showing top 4 items</p>
                </div>
              </div>
              <Link href="/inventory" className="text-[11px] font-bold text-[#F47721] hover:underline flex items-center gap-0.5">
                <span>View More</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {dataLoading && inventoryItems.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-[#666666]">
                <Loader2 className="h-5 w-5 animate-spin text-[#F47721]" />
                <p className="text-xs font-semibold">Loading stocks...</p>
              </div>
            ) : visibleInventory.length === 0 ? (
              <div className="p-5 text-center">
                <CheckCircle2 className="h-6 w-6 text-[#269B62] mx-auto mb-1" />
                <p className="text-xs text-[#666666]">No inventory items found.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleInventory.map((item) => {
                  const isLow = item.track_inventory && item.stock_quantity <= item.low_stock_threshold;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl p-3 border flex items-center justify-between gap-2 text-xs transition ${
                        isLow
                          ? 'bg-amber-50/40 border-amber-200/60'
                          : 'bg-[#FAFAFA] border-[#EEEEEE]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-[#252525] truncate">{item.name}</p>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[10px] text-[#666666]">
                          {item.category_name && (
                            <span className="truncate max-w-[100px]">{item.category_name}</span>
                          )}
                          <span>•</span>
                          <span
                            className={`font-bold ${
                              item.is_available ? 'text-[#269B62]' : 'text-[#D94A43]'
                            }`}
                          >
                            {item.is_available ? 'Available' : '86 / Unavailable'}
                          </span>
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        {item.track_inventory ? (
                          <span
                            className={`inline-block rounded-lg px-2.5 py-1 font-mono text-[11px] font-black tabular-nums border ${
                              item.stock_quantity === 0
                                ? 'bg-red-50 text-[#D94A43] border-red-200'
                                : isLow
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : 'bg-white text-[#252525] border-[#EEEEEE]'
                            }`}
                          >
                            {item.stock_quantity} left
                          </span>
                        ) : (
                          <span className="inline-block rounded-lg bg-white border border-[#EEEEEE] px-2.5 py-1 text-[10px] font-bold text-[#666666]">
                            Unlimited
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#FFF7F0] to-white border border-[#F47721]/20 p-5 shadow-xs flex items-center gap-4">
            <img
              src="/icons/cafe ico 1.png"
              alt="Cafeteria Icon"
              className="h-12 w-12 object-contain flex-shrink-0"
            />
            <div className="min-w-0">
              <img src="/lg_title_blk.svg" alt="Cafeteria CEV" className="h-4 w-auto object-contain" />
              <p className="text-[11px] text-[#666666] mt-1">
                Counter #1 Pickup &amp; Inventory Dispatch
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
