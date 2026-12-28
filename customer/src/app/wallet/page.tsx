'use client';

import { useState, useEffect, useCallback, useRef, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import jsQR from 'jsqr';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { QRCodeSvg } from '../../components/QRCodeSvg';
import { useAuth } from '../../context/AuthContext';
import { loadRazorpayScript } from '../../lib/razorpay';
import { isTauriApp } from '../../lib/tauriAuth';
import {
  buildTauriPayUrl,
  openExternalPaymentUrl,
  openNativeRazorpayInApp,
} from '../../lib/tauriPayment';
import {
  RefreshCw,
  QrCode,
  Camera,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
} from 'lucide-react';

interface WalletSummary {
  user_id: string;
  balance_paise: number;
  balance_inr: string;
}

interface VerifiedFriendTarget {
  qr_token: string;
  target_user: {
    id: string;
    display_name: string;
    account_type: string;
    avatar_key?: string | null;
  };
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
const AMOUNT_PRESETS_RUPEES = [50, 100, 200, 500];

export default function CustomerWalletPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading, session } = useAuth();

  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [qrToken, setQrToken] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showFriendScanner, setShowFriendScanner] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verifyingFriend, setVerifyingFriend] = useState(false);
  const [verifiedFriend, setVerifiedFriend] = useState<VerifiedFriendTarget | null>(null);
  const [rechargeRupees, setRechargeRupees] = useState('100');
  const [payingFriend, setPayingFriend] = useState(false);
  const [friendFlowError, setFriendFlowError] = useState<string | null>(null);
  const [friendFlowNotice, setFriendFlowNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login?redirect=/wallet');
    }
  }, [authLoading, user, router]);

  const loadWallet = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/wallet/me?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to load wallet');
      }
      setWallet(json.data.wallet);
      if (json.data.qr_token) {
        setQrToken(String(json.data.qr_token));
      } else {
        const qrRes = await fetch(`${API_BASE_URL}/api/v1/wallet/qr`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({}),
        });
        const qrJson = await qrRes.json();
        if (qrRes.ok && qrJson.success && qrJson.data?.qr_token) {
          setQrToken(String(qrJson.data.qr_token));
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load wallet');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    if (!authLoading && session?.access_token) {
      loadWallet();
    }
  }, [authLoading, session?.access_token, loadWallet]);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const verifyFriendQrPayload = useCallback(
    async (rawQr: string) => {
      if (!session?.access_token || !rawQr.trim()) return;
      setVerifyingFriend(true);
      setFriendFlowError(null);
      setFriendFlowNotice(null);

      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/wallet/friend/verify-qr`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ qr_token: rawQr.trim() }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error?.message || 'Invalid Wallet QR code');
        }
        stopCamera();
        setShowFriendScanner(false);
        setVerifiedFriend(json.data);
      } catch (err: any) {
        setFriendFlowError(err?.message || 'Unable to verify Wallet QR');
      } finally {
        setVerifyingFriend(false);
      }
    },
    [session?.access_token, stopCamera]
  );

  useEffect(() => {
    if (!showFriendScanner) {
      stopCamera();
      return;
    }

    let cancelled = false;

    async function startCamera() {
      setCameraError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const BarcodeDet = (window as any).BarcodeDetector;
        const detector = BarcodeDet ? new BarcodeDet({ formats: ['qr_code'] }) : null;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          const vid = videoRef.current;
          if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
            try {
              if (detector) {
                const codes = await detector.detect(vid);
                if (codes && codes.length > 0 && codes[0]?.rawValue) {
                  await verifyFriendQrPayload(codes[0].rawValue);
                  return;
                }
              }
              if (ctx) {
                canvas.width = vid.videoWidth;
                canvas.height = vid.videoHeight;
                ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height);
                if (decoded?.data) {
                  await verifyFriendQrPayload(decoded.data);
                  return;
                }
              }
            } catch {}
          }
          if (!cancelled) {
            scanTimerRef.current = window.setTimeout(tick, 220);
          }
        };

        scanTimerRef.current = window.setTimeout(tick, 250);
      } catch {
        if (!cancelled) {
          setCameraError('Camera unavailable. Upload your friend Wallet QR image below.');
        }
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [showFriendScanner, stopCamera, verifyFriendQrPayload]);

  const handleImageFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);
        if (code?.data) {
          verifyFriendQrPayload(code.data);
        } else {
          setFriendFlowError('No valid QR code found in the selected image');
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const pollFriendTopupConfirmation = useCallback(
    async (razorpayOrderId: string, targetName: string, amountPaise: number) => {
      if (!session?.access_token) return;
      setFriendFlowNotice(
        `Payment received for ${targetName}. Waiting for Razorpay webhook confirmation...`
      );
      for (let i = 0; i < 15; i++) {
        try {
          const res = await fetch(
            `${API_BASE_URL}/api/v1/wallet/topup-status/${encodeURIComponent(razorpayOrderId)}`,
            {
              headers: { Authorization: `Bearer ${session.access_token}` },
              cache: 'no-store',
            }
          );
          if (res.ok) {
            const json = await res.json();
            if (json.data?.credited) {
              setFriendFlowNotice(
                `Verified: ₹${(amountPaise / 100).toFixed(2)} credited to ${targetName}'s wallet.`
              );
              setVerifiedFriend(null);
              await loadWallet();
              return;
            }
            if (json.data?.status === 'failed') {
              setFriendFlowNotice(null);
              setFriendFlowError(json.data.error || 'Recharge payment failed');
              return;
            }
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 2000));
      }
      setFriendFlowNotice(
        `Payment submitted for ${targetName}. Wallet updates once Razorpay webhook confirms.`
      );
      setVerifiedFriend(null);
      await loadWallet();
    },
    [session?.access_token, loadWallet]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !session?.access_token) return;
    const params = new URLSearchParams(window.location.search);
    const topupStatus = params.get('topup');
    const rzpOrder = params.get('rzp_order');
    const reason = params.get('reason');
    if (topupStatus === 'processing' && rzpOrder) {
      pollFriendTopupConfirmation(rzpOrder, 'your friend', 0);
    } else if (topupStatus === 'failed' && reason) {
      setFriendFlowError(reason);
    }
  }, [session?.access_token, pollFriendTopupConfirmation]);

  const handlePayFriendRecharge = async () => {
    if (!session?.access_token || !verifiedFriend) return;
    const rupees = parseFloat(rechargeRupees);
    if (isNaN(rupees) || rupees < 10) {
      setFriendFlowError('Minimum online recharge amount is ₹10.00');
      return;
    }
    if (rupees > 5000) {
      setFriendFlowError('Maximum single online recharge is ₹5,000.00');
      return;
    }

    const amountPaise = Math.round(rupees * 100);
    setPayingFriend(true);
    setFriendFlowError(null);
    setFriendFlowNotice(null);

    try {
      const createRes = await fetch(`${API_BASE_URL}/api/v1/wallet/friend/create-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          qr_token: verifiedFriend.qr_token,
          amount_paise: amountPaise,
        }),
      });

      const createJson = await createRes.json();
      if (!createRes.ok || !createJson.success) {
        throw new Error(createJson.error?.message || 'Failed to initiate friend recharge');
      }

      const { razorpay_order_id, razorpay_key_id } = createJson.data;
      const prefill = {
        name: profile?.display_name || user?.email?.split('@')[0] || '',
        email: user?.email || '',
        contact: profile?.phone || '',
      };

      if (isTauriApp()) {
        if (!razorpay_key_id) {
          throw new Error('Razorpay key is not configured');
        }
        const nativeRes = await openNativeRazorpayInApp({
          key: razorpay_key_id,
          order_id: razorpay_order_id,
          amount: amountPaise,
          currency: 'INR',
          name: 'Cafeteria CEV',
          description: `Wallet Recharge for ${verifiedFriend.target_user.display_name}`,
          prefill,
          theme: { color: '#ff5e3a' },
        });

        if (nativeRes.status === 'success') {
          await pollFriendTopupConfirmation(
            razorpay_order_id,
            verifiedFriend.target_user.display_name,
            amountPaise
          );
          setPayingFriend(false);
          return;
        }

        if (nativeRes.status === 'cancelled' || nativeRes.status === 'failed') {
          setFriendFlowError(
            nativeRes.status === 'cancelled'
              ? 'Payment cancelled.'
              : nativeRes.message || 'Payment failed at gateway.'
          );
          setPayingFriend(false);
          return;
        }

        const payUrl = buildTauriPayUrl({
          key: razorpay_key_id,
          razorpayOrderId: razorpay_order_id,
          amountPaise,
          orderNumber: verifiedFriend.target_user.display_name,
          type: 'wallet_topup',
          prefill,
        });
        await openExternalPaymentUrl(payUrl);
        setFriendFlowNotice('Complete Razorpay payment in your browser. Your friend wallet will credit once confirmed.');
        setVerifiedFriend(null);
        setPayingFriend(false);
        return;
      }

      const scriptOk = await loadRazorpayScript();
      if (!scriptOk || !(window as any).Razorpay || !razorpay_key_id) {
        throw new Error('Unable to load Razorpay Checkout');
      }

      const rzp = new (window as any).Razorpay({
        key: razorpay_key_id,
        amount: amountPaise,
        currency: 'INR',
        name: 'Cafeteria CEV',
        description: `Friend Wallet Recharge for ${verifiedFriend.target_user.display_name}`,
        order_id: razorpay_order_id,
        prefill,
        theme: { color: '#ff5e3a' },
        handler: async () => {
          await pollFriendTopupConfirmation(
            razorpay_order_id,
            verifiedFriend.target_user.display_name,
            amountPaise
          );
          setPayingFriend(false);
        },
        modal: {
          ondismiss: () => {
            setPayingFriend(false);
          },
        },
      });
      rzp.on('payment.failed', (failRes: any) => {
        setFriendFlowError(failRes?.error?.description || 'Payment failed at gateway');
        setPayingFriend(false);
      });
      rzp.open();
    } catch (err: any) {
      setFriendFlowError(err?.message || 'Error processing friend recharge');
      setPayingFriend(false);
    }
  };

  return (
    <>
      <Header />
      <div className="md:hidden">
        <header className="rounded-b-[2.5rem] bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] p-5 pb-7 text-white shadow-xl shadow-orange-500/15 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-white mt-0.5">
              Cafeteria Wallet
            </h1>
            <p className="mt-1 text-xs text-orange-100">
              Cafeteria CEV Prepaid Credit
            </p>
          </div>
          <button
            type="button"
            onClick={loadWallet}
            aria-label="Refresh wallet balance"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition active:scale-95"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </header>
      </div>

      <main className="flex-1 bg-[#fafaf9] dark:bg-[#0d0e12] py-6 px-4 sm:px-6 lg:px-8 pb-32 md:pb-16 transition-colors duration-200">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="hidden md:block">
            <div className="rounded-3xl bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] p-7 text-white shadow-xl shadow-orange-500/15 flex items-center justify-between gap-4">
              <div>
                <h1 className="text-3xl font-black tracking-tight text-white">
                  Cafeteria Wallet
                </h1>
                <p className="mt-1 text-xs text-orange-100">
                  Prepaid meal credit redeemable at Cafeteria CEV
                </p>
              </div>
              <button
                type="button"
                onClick={loadWallet}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/20 hover:bg-white/30 px-4 py-2 text-xs font-bold text-white transition active:scale-95"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {friendFlowNotice && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              <span>{friendFlowNotice}</span>
            </div>
          )}

          {friendFlowError && !showFriendScanner && !verifiedFriend && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{friendFlowError}</span>
            </div>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 shadow-xs flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Available Balance
                  </span>
                  <span className="rounded-full bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-500/30 px-2.5 py-0.5 text-[10px] font-bold text-[#ff5e3a]">
                    Non-Withdrawable
                  </span>
                </div>

                {loading ? (
                  <div className="py-4 flex items-center gap-2 text-stone-400 text-xs">
                    <Loader2 className="h-5 w-5 animate-spin text-[#ff5e3a]" />
                    <span>Loading balance...</span>
                  </div>
                ) : (
                  <div className="font-mono text-4xl font-black tracking-tight text-stone-900 dark:text-white tabular-nums">
                    ₹{((wallet?.balance_paise || 0) / 100).toFixed(2)}
                  </div>
                )}

                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Use directly at checkout with zero gateway fees.
                </p>
              </div>

              <div className="pt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFriendFlowError(null);
                    setFriendFlowNotice(null);
                    setShowFriendScanner(true);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-4 py-3 text-xs font-black text-white shadow-md shadow-orange-500/20 hover:opacity-95 active:scale-95 transition"
                >
                  <Camera className="h-4 w-4" />
                  <span>Recharge a Friend</span>
                </button>
                <Link
                  href="/menu"
                  className="inline-flex items-center justify-center rounded-full border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-white/5 px-4 py-3 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-white/10 transition"
                >
                  Order Food
                </Link>
              </div>
            </div>

            <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 shadow-xs flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-full flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                  <QrCode className="h-4 w-4 text-[#ff5e3a]" />
                  <span>My Wallet QR</span>
                </span>
                <span className="rounded-full bg-stone-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-stone-600 dark:text-stone-300">
                  Store &amp; Friend
                </span>
              </div>

              <div className="p-4 bg-white rounded-3xl border border-stone-200 shadow-sm min-h-[212px] flex items-center justify-center">
                {loading || !qrToken ? (
                  <div className="flex flex-col items-center gap-2 text-stone-400">
                    <Loader2 className="h-6 w-6 animate-spin text-[#ff5e3a]" />
                    <span className="text-[11px] font-medium">Loading QR...</span>
                  </div>
                ) : (
                  <QRCodeSvg value={qrToken} size={184} />
                )}
              </div>

              <p className="text-[11px] text-stone-500 dark:text-stone-400 max-w-xs">
                Show at the counter for cash recharge or to a friend for online top-up.
              </p>
            </div>
          </div>
        </div>
      </main>

      {showFriendScanner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#161822] border border-stone-200 dark:border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-stone-900 dark:text-white">
                  Scan Friend Wallet QR
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Point camera at your friend&apos;s Wallet QR code
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFriendScanner(false)}
                className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {friendFlowError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
                {friendFlowError}
              </div>
            )}

            <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              {cameraError && (
                <div className="absolute inset-0 flex items-center justify-center p-5 text-center text-xs text-white bg-black/80">
                  {cameraError}
                </div>
              )}
              {verifyingFriend && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-white gap-2 text-xs font-bold">
                  <Loader2 className="h-5 w-5 animate-spin text-[#ff5e3a]" />
                  <span>Verifying QR...</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-white/10 px-3 py-2 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-white/5"
              >
                <ImageIcon className="h-3.5 w-3.5 text-[#ff5e3a]" />
                <span>Upload QR Image</span>
              </button>
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFileUpload}
                className="hidden"
              />
            </div>
          </div>
        </div>
      )}

      {verifiedFriend && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#161822] border border-stone-200 dark:border-white/10 p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 dark:border-white/10 pb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#ff5e3a]">
                  Wallet Verified
                </span>
                <h2 className="text-lg font-black text-stone-900 dark:text-white">
                  Recharge {verifiedFriend.target_user.display_name}
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Online payment via Razorpay credits after webhook settlement.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVerifiedFriend(null)}
                className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {friendFlowError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
                {friendFlowError}
              </div>
            )}

            <div className="space-y-3">
              <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                Amount (₹10 min · ₹5,000 max)
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-mono text-base font-bold text-stone-400">
                  ₹
                </span>
                <input
                  type="number"
                  min="10"
                  max="5000"
                  step="1"
                  value={rechargeRupees}
                  onChange={(e) => setRechargeRupees(e.target.value)}
                  className="w-full rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#12131a] pl-9 pr-4 py-3 text-base font-mono font-black text-stone-900 dark:text-white focus:border-[#ff5e3a] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {AMOUNT_PRESETS_RUPEES.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setRechargeRupees(String(amt))}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                      Number(rechargeRupees) === amt
                        ? 'border-[#ff5e3a] bg-[#ff5e3a] text-white'
                        : 'border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-white/5 text-stone-700 dark:text-stone-300 hover:border-[#ff5e3a]'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handlePayFriendRecharge}
              disabled={payingFriend}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] py-3.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-orange-500/20 hover:opacity-95 disabled:opacity-50 transition"
            >
              {payingFriend ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Processing Razorpay...</span>
                </>
              ) : (
                <span>Pay ₹{(Number(rechargeRupees) || 0).toFixed(2)}</span>
              )}
            </button>
          </div>
        </div>
      )}

      <Footer />
    </>
  );
}
