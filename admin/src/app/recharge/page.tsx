'use client';

import { Suspense, useState, useEffect, useCallback, useRef, type ChangeEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import jsQR from 'jsqr';
import {
  Camera,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Flashlight,
  FlashlightOff,
  RotateCcw,
  X,
} from 'lucide-react';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;
const AMOUNT_PRESETS_RUPEES = [50, 100, 200, 500, 1000];

interface VerifiedStudentTarget {
  qr_token: string;
  id: string;
  display_name: string;
  email: string | null;
  phone: string | null;
  account_type: string;
  balance_paise: number;
}

function extractWalletToken(raw: string): string {
  const trimmed = raw.trim().replace(/^#/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.qr_token) return String(parsed.qr_token).trim();
      if (parsed.token) return String(parsed.token).trim();
    } catch { }
  }
  const unifiedMatch = trimmed.match(/CEV-WLT-1\.[0-9a-f-]+\.[0-9a-f]+/i);
  if (unifiedMatch) return unifiedMatch[0];
  const legacyMatch = trimmed.match(/CEV-W(?:ST|FR)-1\.[0-9a-f-]+\.\d+\.[0-9a-f]+/i);
  if (legacyMatch) return legacyMatch[0];
  return trimmed;
}

function playScanBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.15);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.15);
  } catch { }
}

function RechargeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token');
  const {
    adminUser,
    isUnauthorized,
    loading: authLoading,
    session,
    role,
    canAccessRecharge,
  } = useAdminAuth();

  const [verifyingQr, setVerifyingQr] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedStudent, setVerifiedStudent] = useState<VerifiedStudentTarget | null>(null);

  const [amountRupees, setAmountRupees] = useState('100');
  const [cashNote, setCashNote] = useState('');
  const [submittingRecharge, setSubmittingRecharge] = useState(false);
  const [rechargeError, setRechargeError] = useState<string | null>(null);
  const [lastRechargeBanner, setLastRechargeBanner] = useState<{
    studentName: string;
    creditedPaise: number;
    newBalancePaise: number;
    txId: string;
  } | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastScanTsRef = useRef<number>(0);
  const isPausedRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoVerifiedInitialRef = useRef<boolean>(false);
  const barcodeDetectBusyRef = useRef<boolean>(false);
  const startingCameraRef = useRef<boolean>(false);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canAccessRecharge) {
        router.replace(getAdminRoleHomePath(role));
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
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const verifyWalletQrToken = useCallback(
    async (rawToken: string) => {
      const cleaned = extractWalletToken(rawToken);
      if (!cleaned || !session?.access_token) return;

      setVerifyingQr(true);
      setVerifyError(null);
      setRechargeError(null);
      isPausedRef.current = true;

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
            'Unrecognized Wallet QR code.'
          );
        }

        const student = json.data.student;
        stopCamera();
        setVerifiedStudent({
          qr_token: String(json.data.qr_token || cleaned),
          id: String(student.id || ''),
          display_name: String(student.display_name || student.email || 'Student'),
          email: student.email ? String(student.email) : null,
          phone: student.phone ? String(student.phone) : null,
          account_type: String(student.account_type || 'student'),
          balance_paise: Number(student.balance_paise || 0),
        });
        setAmountRupees('100');
        setCashNote('');
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Invalid Wallet QR code';
        setVerifyError(msg);
      } finally {
        setVerifyingQr(false);
      }
    },
    [session?.access_token, stopCamera]
  );

  const onCodeDetected = useCallback(
    (rawCode: string) => {
      const now = Date.now();
      if (now - lastScanTsRef.current < 1800) return;
      lastScanTsRef.current = now;
      playScanBeep();
      void verifyWalletQrToken(rawCode);
    },
    [verifyWalletQrToken]
  );

  const scanCameraFrame = useCallback(() => {
    if (!cameraActive || isPausedRef.current || !videoRef.current) return;
    const video = videoRef.current;
    if (video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas');
      }
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        if (typeof window !== 'undefined' && 'BarcodeDetector' in window && !barcodeDetectBusyRef.current) {
          barcodeDetectBusyRef.current = true;
          try {
            const detector = new (window as unknown as {
              BarcodeDetector: new (opts: { formats: string[] }) => {
                detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>;
              };
            }).BarcodeDetector({ formats: ['qr_code'] });
            detector
              .detect(video)
              .then((barcodes) => {
                if (barcodes?.[0]?.rawValue) {
                  onCodeDetected(barcodes[0].rawValue);
                }
              })
              .catch(() => { })
              .finally(() => {
                barcodeDetectBusyRef.current = false;
              });
          } catch {
            barcodeDetectBusyRef.current = false;
          }
        }

        try {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
            inversionAttempts: 'dontInvert',
          });
          if (decoded?.data) {
            onCodeDetected(decoded.data);
            return;
          }
        } catch { }
      }
    }
    animFrameRef.current = requestAnimationFrame(scanCameraFrame);
  }, [cameraActive, onCodeDetected]);

  const startCamera = useCallback(async () => {
    if (startingCameraRef.current) return;
    startingCameraRef.current = true;
    stopCamera();
    setCameraError(null);
    isPausedRef.current = false;

    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is unavailable in this browser.');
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
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      if (isPausedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        try {
          const caps = (track.getCapabilities?.() || {}) as { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        } catch { }
      }
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setCameraError(err instanceof Error ? err.message : 'Unable to start camera.');
      setCameraActive(false);
    } finally {
      startingCameraRef.current = false;
    }
  }, [stopCamera]);

  useEffect(() => {
    if (cameraActive && !isPausedRef.current) {
      animFrameRef.current = requestAnimationFrame(scanCameraFrame);
    }
    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [cameraActive, scanCameraFrame]);

  useEffect(() => {
    if (authLoading || !adminUser || isUnauthorized || !canAccessRecharge || !session?.access_token) {
      return;
    }

    if (initialToken && !autoVerifiedInitialRef.current) {
      autoVerifiedInitialRef.current = true;
      void verifyWalletQrToken(initialToken);
      return () => {
        stopCamera();
      };
    }

    if (!streamRef.current && !isPausedRef.current) {
      void startCamera();
    }

    return () => {
      stopCamera();
    };
  }, [
    authLoading,
    adminUser,
    isUnauthorized,
    canAccessRecharge,
    session?.access_token,
    initialToken,
    verifyWalletQrToken,
    startCamera,
    stopCamera,
  ]);

  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next }] as unknown as MediaTrackConstraintSet[],
      });
      setTorchOn(next);
    } catch { }
  };

  const handleImageFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVerifyError(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = async () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height);
        if (decoded?.data) {
          onCodeDetected(decoded.data);
          return;
        }
        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          try {
            const detector = new (window as unknown as {
              BarcodeDetector: new (opts: { formats: string[] }) => {
                detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>;
              };
            }).BarcodeDetector({ formats: ['qr_code'] });
            const found = await detector.detect(c);
            if (found?.[0]?.rawValue) {
              onCodeDetected(found[0].rawValue);
              return;
            }
          } catch { }
        }
        setVerifyError('No readable QR code found inside the selected image.');
      };
      img.onerror = () => {
        setVerifyError('Could not read the selected image file.');
      };
      img.src = String(ev.target?.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleClosePopupAndResume = () => {
    setVerifiedStudent(null);
    setVerifyError(null);
    setRechargeError(null);
    isPausedRef.current = false;
    void startCamera();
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

      const newBalance = Number(json.data.balance_paise ?? 0);
      setLastRechargeBanner({
        studentName: verifiedStudent.display_name,
        creditedPaise: parsedAmountPaise,
        newBalancePaise: newBalance,
        txId: String(json.data.transaction?.id || json.data.reference_code || ''),
      });
      setVerifiedStudent(null);
      isPausedRef.current = false;
      void startCamera();
    } catch (err: unknown) {
      setRechargeError(err instanceof Error ? err.message : 'Unable to credit wallet.');
    } finally {
      setSubmittingRecharge(false);
    }
  };

  if (authLoading || !adminUser || isUnauthorized || !canAccessRecharge) {
    return <AdminPageSkeleton variant="scanner" />;
  }

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-6 pb-28 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-6 admin-page-enter">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#e7e5e4] pb-5">
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#1c1917]">
                  Wallet Recharge
                </h1>
                <p className="mt-1 text-xs text-[#57534e]">
                  Scan Wallet QR code
                </p>
              </div>
              <button
                type="button"
                onClick={handleClosePopupAndResume}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] transition self-start sm:self-auto"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Scanner</span>
              </button>
            </div>

            {lastRechargeBanner && (
              <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-xs text-[#269B62] flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold">
                      Credited ₹{(lastRechargeBanner.creditedPaise / 100).toFixed(2)} to {lastRechargeBanner.studentName}
                    </p>
                    <p className="text-[11px]">
                      New Balance: ₹{(lastRechargeBanner.newBalancePaise / 100).toFixed(2)}
                      {lastRechargeBanner.txId ? ` · Tx ${lastRechargeBanner.txId.slice(0, 8)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLastRechargeBanner(null)}
                  className="rounded-lg p-1 text-[#269B62]/70 hover:text-[#269B62]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="relative aspect-square max-w-md mx-auto w-full overflow-hidden rounded-3xl bg-[#0e0f13] border border-[#e7e5e4] shadow-xl flex items-center justify-center">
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
                onChange={handleImageFileUpload}
                className="hidden"
              />

              <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
                {cameraActive && torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md border transition ${torchOn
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
                  className="flex h-10 items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/20 px-3.5 text-xs font-bold text-white hover:bg-black/75 transition"
                  title="Upload QR Image"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span>Upload</span>
                </button>
              </div>

              {cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <div className="relative h-56 w-56 sm:h-64 sm:w-64 rounded-3xl">
                    <div className="absolute top-0 left-0 h-8 w-8 border-t-4 border-l-4 border-[#FF5200] rounded-tl-2xl" />
                    <div className="absolute top-0 right-0 h-8 w-8 border-t-4 border-r-4 border-[#FF5200] rounded-tr-2xl" />
                    <div className="absolute bottom-0 left-0 h-8 w-8 border-b-4 border-l-4 border-[#FF5200] rounded-bl-2xl" />
                    <div className="absolute bottom-0 right-0 h-8 w-8 border-b-4 border-r-4 border-[#FF5200] rounded-br-2xl" />
                  </div>
                </div>
              )}

              {!cameraActive && !cameraError && (
                <div className="flex flex-col items-center gap-3 p-6 text-center text-white/80">
                  <Camera className="h-10 w-10 text-[#FF5200]" />
                  <p className="text-xs font-semibold">Starting QR scanner...</p>
                </div>
              )}

              {cameraError && (
                <div className="flex flex-col items-center gap-3 p-6 text-center text-white/90">
                  <AlertCircle className="h-8 w-8 text-amber-400" />
                  <p className="text-xs max-w-xs">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => startCamera()}
                    className="rounded-full bg-[#FF5200] px-4 py-2 text-xs font-bold text-white"
                  >
                    Retry
                  </button>
                </div>
              )}

              {verifyingQr && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/75 text-white">
                  <Loader2 className="h-8 w-8 animate-spin text-[#FF5200]" />
                  <p className="text-xs font-bold">Verifying...</p>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {verifyError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-2xl text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-[#D94A43]">
              <AlertCircle className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#1c1917]">Invalid QR</h3>
              <p className="mt-1 text-xs text-[#57534e]">{verifyError}</p>
            </div>
            <button
              type="button"
              onClick={handleClosePopupAndResume}
              className="w-full rounded-full bg-[#FF5200] hover:bg-[#E04800] py-3 text-xs font-black uppercase tracking-wider text-white"
            >
              Scan Again
            </button>
          </div>
        </div>
      )}

      {verifiedStudent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#e7e5e4] pb-3.5">
              <div className="flex items-center gap-2">
                <div>
                  <h2 className="text-sm font-black text-[#1c1917]">Cash Recharge</h2>
                  <p className="text-[11px] text-[#57534e]">Collect cash and confirm wallet credit</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClosePopupAndResume}
                className="rounded-full p-1.5 text-[#78716c] hover:text-[#1c1917] hover:bg-[#fafaf9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-[#FF5200]/25 bg-[#fff1ea] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black text-[#1c1917] truncate">
                    {verifiedStudent.display_name}
                  </span>
                  <span className="rounded-full bg-white border border-[#e7e5e4] px-2 py-0.5 text-[10px] font-bold uppercase text-[#57534e]">
                    {verifiedStudent.account_type}
                  </span>
                </div>
                <p className="text-[11px] text-[#57534e] truncate mt-0.5">
                  {verifiedStudent.email || verifiedStudent.phone || verifiedStudent.id}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] font-bold uppercase text-[#57534e] block">Balance</span>
                <span className="font-mono text-lg font-black text-[#1c1917] tabular-nums">
                  ₹{(verifiedStudent.balance_paise / 100).toFixed(2)}
                </span>
              </div>
            </div>

            {rechargeError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-[#D94A43] flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{rechargeError}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#57534e]">
                Cash Collected (INR)
              </label>
              <div className="flex flex-wrap gap-2">
                {AMOUNT_PRESETS_RUPEES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountRupees(String(preset))}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${Number(amountRupees) === preset
                      ? 'border-[#FF5200] bg-[#fff1ea] text-[#FF5200]'
                      : 'border-[#e7e5e4] bg-[#fafaf9] text-[#1c1917] hover:bg-gray-100'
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
                className="w-full rounded-xl border border-[#e7e5e4] bg-white px-4 py-3 font-mono text-lg font-extrabold text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#57534e] mb-1.5">
                Note (Optional)
              </label>
              <input
                type="text"
                value={cashNote}
                onChange={(e) => setCashNote(e.target.value)}
                placeholder="e.g., Cash counter"
                className="w-full rounded-xl border border-[#e7e5e4] bg-[#fafaf9] px-3.5 py-2.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleClosePopupAndResume}
                disabled={submittingRecharge}
                className="rounded-full border border-[#e7e5e4] bg-white px-4 py-3 text-xs font-bold text-[#57534e] hover:bg-[#fafaf9]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStoreRecharge}
                disabled={submittingRecharge || parsedAmountPaise < 100 || parsedAmountPaise > 500000}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] py-3 px-5 text-xs font-black uppercase tracking-wider text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50"
              >
                <span>
                  {submittingRecharge
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : `Credit ₹${Math.max(0, parsedAmountRupees || 0).toFixed(2)}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminRechargePage() {
  return (
    <Suspense fallback={<AdminPageSkeleton variant="scanner" />}>
      <RechargeContent />
    </Suspense>
  );
}
