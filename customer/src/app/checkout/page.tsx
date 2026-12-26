'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import {
  ArrowLeft,
  AlertCircle,
  Loader2,
  User,
  AlertTriangle,
  CreditCard,
  Building2,
  ExternalLink,
  RefreshCw,
  Wallet,
} from 'lucide-react';

import { loadRazorpayScript } from '../../lib/razorpay';
import { supabase } from '../../lib/supabase';
import { isTauriApp, type TauriPaymentDeepLinkDetail } from '../../lib/tauriAuth';
import {
  buildTauriPayUrl,
  clearPendingTauriPayment,
  loadPendingTauriPayment,
  openExternalPaymentUrl,
  openNativeRazorpayInApp,
  savePendingTauriPayment,
  subscribeTauriPaymentResume,
  type PendingTauriCheckoutOrder,
} from '../../lib/tauriPayment';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
const PENDING_WEB_ORDER_KEY = 'cafteria_pending_web_order';

interface PendingWebCheckoutOrder {
  razorpayOrderId: string;
  orderNumber?: string;
  createdAt: number;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading, session } = useAuth();
  const { items, clearCart, subtotal, itemCount, sessionId, pauseTimer, resumeTimer } = useCart();

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validating, setValidating] = useState(true);
  const [unavailableItems, setUnavailableItems] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'wallet' | 'pay_later'>('razorpay');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [loadingWallet, setLoadingWallet] = useState(false);
  const [pendingPayLater, setPendingPayLater] = useState<number>(0);
  const [pendingTauriOrder, setPendingTauriOrder] = useState<PendingTauriCheckoutOrder | null>(null);
  const [checkingTauriPayment, setCheckingTauriPayment] = useState(false);
  const verifyingTauriRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [items, paymentMethod]);

  const isFacultyOrStaff = ['faculty', 'staff', 'staff_t'].includes(
    profile?.approved_account_type || profile?.account_type || ''
  );

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    if (session?.access_token) return session.access_token;
    try {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token || null;
    } catch {
      return null;
    }
  }, [session?.access_token]);

  const finishPaidOrder = useCallback(
    (confirmedOrder: any, fallbackOrderId?: string | null) => {
      const confirmedOrderId = confirmedOrder?.id || confirmedOrder?.order_id || fallbackOrderId;
      if (!confirmedOrderId) return false;
      try {
        window.sessionStorage.setItem(
          `cafteria_receipt_preview_${confirmedOrderId}`,
          JSON.stringify(confirmedOrder)
        );
        window.localStorage.removeItem(PENDING_WEB_ORDER_KEY);
      } catch {}
      clearPendingTauriPayment('order');
      setPendingTauriOrder(null);
      idempotencyKeyRef.current = null;
      clearCart();
      router.replace(`/checkout/success/?order_id=${confirmedOrderId}`);
      return true;
    },
    [clearCart, router]
  );

  const checkIntentPaidStatus = useCallback(
    async (razorpayOrderId: string): Promise<any | null> => {
      const token = await getAccessToken();
      if (!token || !razorpayOrderId) return null;
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/v1/orders/intent-status/${encodeURIComponent(razorpayOrderId)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: 'no-store',
          }
        );
        if (!res.ok) return null;
        const json = await res.json();
        if (json.success && json.data?.paid && json.data?.order) {
          return json.data.order;
        }
      } catch {}
      return null;
    },
    [getAccessToken]
  );

  useEffect(() => {
    if (!isTauriApp()) {
      loadRazorpayScript();
    } else {
      const existing = loadPendingTauriPayment<PendingTauriCheckoutOrder>('order');
      if (existing) {
        setPendingTauriOrder(existing);
      }
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;

    const recoverPendingWebPayment = async () => {
      const token = await getAccessToken();
      if (!token || !active) return;

      try {
        const raw = window.localStorage.getItem(PENDING_WEB_ORDER_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PendingWebCheckoutOrder;
          if (parsed?.razorpayOrderId && Date.now() - Number(parsed.createdAt || 0) < 30 * 60 * 1000) {
            const recovered = await checkIntentPaidStatus(parsed.razorpayOrderId);
            if (recovered && active) {
              finishPaidOrder(recovered);
              return;
            }
          } else {
            window.localStorage.removeItem(PENDING_WEB_ORDER_KEY);
          }
        }
      } catch {}

      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/orders/reconcile-pending`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: 'no-store',
        });
        if (res.ok && active) {
          const json = await res.json();
          const recoveredOrders = Array.isArray(json.data?.orders) ? json.data.orders : [];
          if (recoveredOrders.length > 0 && active) {
            finishPaidOrder(recoveredOrders[0]);
          }
        }
      } catch {}
    };

    recoverPendingWebPayment();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        recoverPendingWebPayment();
      }
    };
    const onFocus = () => {
      recoverPendingWebPayment();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [authLoading, user, getAccessToken, checkIntentPaidStatus, finishPaidOrder]);

  const cancelPendingPaymentIntent = useCallback(
    async (razorpayOrderId?: string | null): Promise<any | null> => {
      idempotencyKeyRef.current = null;
      if (!razorpayOrderId) return null;
      const token = await getAccessToken();
      if (!token) return null;
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/orders/cancel-intent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ razorpay_order_id: razorpayOrderId }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data?.paid && json.data?.order) {
            return json.data.order;
          }
        }
      } catch {}
      return null;
    },
    [getAccessToken]
  );

  const verifyPendingTauriOrder = useCallback(
    async (
      target: PendingTauriCheckoutOrder,
      deepLinkDetail?: TauriPaymentDeepLinkDetail,
      manualCheck = false
    ) => {
      if (!session?.access_token || verifyingTauriRef.current) return;
      verifyingTauriRef.current = true;
      if (manualCheck) setCheckingTauriPayment(true);

      try {
        if (target.orderId) {
          const res = await fetch(`${API_BASE_URL}/api/v1/orders/${target.orderId}`, {
            headers: {
              Authorization: `Bearer ${session.access_token}`,
            },
            cache: 'no-store',
          });

          if (res.ok) {
            const json = await res.json();
            if (json.success && json.data?.payment_status === 'paid') {
              try {
                window.sessionStorage.setItem(
                  `cafteria_receipt_preview_${target.orderId}`,
                  JSON.stringify(json.data)
                );
              } catch {}
              clearPendingTauriPayment('order');
              setPendingTauriOrder(null);
              clearCart();
              router.replace(`/checkout/success/?order_id=${target.orderId}`);
              return;
            }
          }
        } else if (target.razorpayOrderId) {
          const res = await fetch(
            `${API_BASE_URL}/api/v1/orders/intent-status/${encodeURIComponent(target.razorpayOrderId)}`,
            {
              headers: {
                Authorization: `Bearer ${session.access_token}`,
              },
              cache: 'no-store',
            }
          );
          if (res.ok) {
            const json = await res.json();
            const paidOrderId = json.data?.order?.id || json.data?.order?.order_id;
            if (json.success && json.data?.paid && paidOrderId) {
              try {
                window.sessionStorage.setItem(
                  `cafteria_receipt_preview_${paidOrderId}`,
                  JSON.stringify(json.data.order)
                );
              } catch {}
              clearPendingTauriPayment('order');
              setPendingTauriOrder(null);
              clearCart();
              router.replace(`/checkout/success/?order_id=${paidOrderId}`);
              return;
            }
          }
        }

        if (deepLinkDetail?.status === 'failed') {
          await cancelPendingPaymentIntent(target.razorpayOrderId);
          await resumeTimer();
          clearPendingTauriPayment('order');
          setPendingTauriOrder(null);
          setError(
            deepLinkDetail.reason
              ? `${deepLinkDetail.reason} Your order was not placed.`
              : 'Payment was not completed. Your order was not placed.'
          );
        } else if (manualCheck) {
          setError('Payment is still pending confirmation. If paid, wait a moment and tap Check Status again.');
        }
      } catch {
        if (manualCheck) {
          setError('Unable to check payment status right now. Please try again.');
        }
      } finally {
        verifyingTauriRef.current = false;
        if (manualCheck) setCheckingTauriPayment(false);
      }
    },
    [session?.access_token, clearCart, router, cancelPendingPaymentIntent, resumeTimer]
  );

  useEffect(() => {
    if (!pendingTauriOrder || !session?.access_token) return;
    verifyPendingTauriOrder(pendingTauriOrder);
    return subscribeTauriPaymentResume('order', (detail) => {
      verifyPendingTauriOrder(pendingTauriOrder, detail);
    });
  }, [pendingTauriOrder, session?.access_token, verifyPendingTauriOrder]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login?redirect=/checkout');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    async function validateCartItems() {
      if (items.length === 0) {
        setValidating(false);
        return;
      }

      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/menu?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            const menuMap = new Map<string, { id: string; name: string; is_available: boolean; is_archived: boolean }>(
              json.data.map((m: any) => [m.id, m])
            );
            const unavailable: string[] = [];

            for (const item of items) {
              const liveItem = menuMap.get(item.id);
              if (!liveItem || !liveItem.is_available || liveItem.is_archived) {
                unavailable.push(item.name);
              }
            }

            setUnavailableItems(unavailable);
          }
        }
      } catch {
      } finally {
        setValidating(false);
      }
    }

    validateCartItems();
  }, [items]);

  useEffect(() => {
    async function loadPayLater() {
      if (!session?.access_token || !isFacultyOrStaff) return;
      try {
        const plRes = await fetch(`${API_BASE_URL}/api/v1/orders/pay-later/pending`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });
        if (plRes.ok) {
          const plJson = await plRes.json();
          if (plJson.success && plJson.data) {
            setPendingPayLater(plJson.data.total_pending || 0);
          }
        }
      } catch { }
    }

    loadPayLater();
  }, [session, isFacultyOrStaff]);

  useEffect(() => {
    async function loadWallet() {
      if (!session?.access_token) return;
      setLoadingWallet(true);
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/wallet/me`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            setWalletBalance(Number(json.data.balance_paise || 0));
          }
        }
      } catch {
      } finally {
        setLoadingWallet(false);
      }
    }

    loadWallet();
  }, [session?.access_token]);

  const completeServerOrderVerification = useCallback(
    async (
      orderId: string | null | undefined,
      paymentPayload: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }
    ) => {
      const token = await getAccessToken();
      if (!token) {
        throw new Error('Authentication session expired while confirming payment. Please open My Orders to sync your receipt.');
      }
      const bodyPayload: Record<string, any> = {
        razorpay_order_id: paymentPayload.razorpay_order_id,
        razorpay_payment_id: paymentPayload.razorpay_payment_id,
        razorpay_signature: paymentPayload.razorpay_signature,
      };
      if (orderId) {
        bodyPayload.order_id = orderId;
      }

      const verifyRes = await fetch(`${API_BASE_URL}/api/v1/orders/verify-payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(bodyPayload),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success) {
        const reconciledOrder = await checkIntentPaidStatus(paymentPayload.razorpay_order_id);
        if (reconciledOrder && finishPaidOrder(reconciledOrder, orderId)) {
          return;
        }
        throw new Error(verifyData.error?.message || 'Payment verification failed on server. Order was not placed.');
      }

      if (!finishPaidOrder(verifyData.data, orderId)) {
        throw new Error('Confirmed order identifier missing. Order was not placed.');
      }
    },
    [getAccessToken, checkIntentPaidStatus, finishPaidOrder]
  );

  const handlePlaceOrder = async () => {
    if (!session?.access_token) {
      setError('Please sign in to place an order');
      return;
    }

    if (items.length === 0) {
      setError('Your cart is empty');
      return;
    }

    if (unavailableItems.length > 0) {
      setError(`Please remove unavailable dishes: ${unavailableItems.join(', ')}`);
      return;
    }

    setSubmitting(true);
    setError(null);

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `idemp-${Date.now()}`;
    }
    const idempotencyKey = idempotencyKeyRef.current;

    try {
      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      };
      if (sessionId) {
        reqHeaders['x-session-id'] = sessionId;
      }

      const res = await fetch(`${API_BASE_URL}/api/v1/orders`, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          items: items.map((i) => ({ menu_item_id: i.id, quantity: i.quantity })),
          payment_method: paymentMethod,
          idempotency_key: idempotencyKey,
          session_id: sessionId || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        idempotencyKeyRef.current = null;
        throw new Error(data.error?.message || 'Failed to place order');
      }

      const orderId = data.data.id || data.data.order_id || '';

      if (paymentMethod === 'razorpay') {
        const razorpayKeyId = data.data.razorpay_key_id || data.data.key_id;

        if (isTauriApp()) {
          if (data.data.razorpay_order_id && String(data.data.razorpay_order_id).startsWith('order_sim_')) {
            await completeServerOrderVerification(orderId, {
              razorpay_order_id: data.data.razorpay_order_id,
              razorpay_payment_id: `pay_sim_${Date.now()}`,
              razorpay_signature: 'simulated_signature',
            });
            return;
          }

          if (!razorpayKeyId || !data.data.razorpay_order_id) {
            throw new Error('Payment gateway authentication key was not provided by the server. Please verify backend gateway configuration.');
          }

          const prefill = {
            name: profile?.display_name || user?.user_metadata?.full_name || '',
            email: user?.email || '',
            contact: profile?.phone || user?.phone || '',
          };

          await pauseTimer();

          const nativeResult = await openNativeRazorpayInApp({
            key: razorpayKeyId,
            order_id: data.data.razorpay_order_id,
            amount: data.data.total,
            currency: 'INR',
            name: 'Cafeteria CEV',
            description: `Takeaway Order #${data.data.order_number}`,
            prefill,
            theme: { color: '#ff5e3a' },
          });

          if (nativeResult.status === 'success') {
            try {
              await completeServerOrderVerification(orderId, {
                razorpay_order_id: nativeResult.razorpay_order_id,
                razorpay_payment_id: nativeResult.razorpay_payment_id,
                razorpay_signature: nativeResult.razorpay_signature,
              });
            } catch (vErr: any) {
              await resumeTimer();
              setError(vErr?.message || 'Payment verification failed. Your order was not placed.');
              setSubmitting(false);
            }
            return;
          }

          if (nativeResult.status === 'cancelled' || nativeResult.status === 'failed') {
            const recoveredOnDismiss = await cancelPendingPaymentIntent(data.data.razorpay_order_id);
            if (recoveredOnDismiss && finishPaidOrder(recoveredOnDismiss, orderId)) {
              return;
            }
            await resumeTimer();
            setError(
              nativeResult.status === 'cancelled'
                ? 'Payment cancelled. Your order was not placed.'
                : `${nativeResult.message || 'Payment failed at payment gateway.'} Your order was not placed.`
            );
            setSubmitting(false);
            return;
          }

          const payUrl = buildTauriPayUrl({
            key: razorpayKeyId,
            razorpayOrderId: data.data.razorpay_order_id,
            orderId: orderId || undefined,
            amountPaise: data.data.total,
            orderNumber: data.data.order_number,
            type: 'order',
            prefill,
          });

          const pendingEntry: PendingTauriCheckoutOrder = {
            kind: 'order',
            orderId,
            orderNumber: data.data.order_number,
            razorpayOrderId: data.data.razorpay_order_id,
            payUrl,
            createdAt: Date.now(),
          };
          savePendingTauriPayment(pendingEntry);
          setPendingTauriOrder(pendingEntry);
          await openExternalPaymentUrl(payUrl);
          setSubmitting(false);
          return;
        }

        const scriptReady = await loadRazorpayScript();
        if (!scriptReady || !(window as any).Razorpay) {
          await cancelPendingPaymentIntent(data.data.razorpay_order_id);
          throw new Error('Payment gateway failed to load. Your order was not placed.');
        }

        if (!razorpayKeyId) {
          await cancelPendingPaymentIntent(data.data.razorpay_order_id);
          throw new Error('Payment gateway authentication key was not provided. Your order was not placed.');
        }

        try {
          window.localStorage.setItem(
            PENDING_WEB_ORDER_KEY,
            JSON.stringify({
              razorpayOrderId: data.data.razorpay_order_id,
              orderNumber: data.data.order_number,
              createdAt: Date.now(),
            })
          );
        } catch {}

        await pauseTimer();

        const options = {
          key: razorpayKeyId,
          amount: data.data.total,
          currency: 'INR',
          name: 'Cafeteria CEV',
          description: `Takeaway Order #${data.data.order_number}`,
          order_id: data.data.razorpay_order_id,
          handler: async function (response: any) {
            try {
              await completeServerOrderVerification(orderId, {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });
            } catch (vErr: any) {
              const recovered = await checkIntentPaidStatus(data.data.razorpay_order_id);
              if (recovered && finishPaidOrder(recovered, orderId)) {
                return;
              }
              await resumeTimer();
              setSubmitting(false);
              setError(vErr?.message || 'Payment verification failed. Your order was not placed.');
            }
          },
          prefill: {
            name: profile?.display_name || user?.user_metadata?.full_name || '',
            email: user?.email || '',
            contact: profile?.phone || user?.phone || '',
          },
          theme: {
            color: '#ff5e3a',
          },
          modal: {
            ondismiss: async function () {
              const recovered = await checkIntentPaidStatus(data.data.razorpay_order_id);
              if (recovered && finishPaidOrder(recovered, orderId)) {
                return;
              }
              idempotencyKeyRef.current = null;
              await resumeTimer();
              setSubmitting(false);
              setError('Payment cancelled or still awaiting bank confirmation. If debited, your order will appear automatically in My Orders.');
            },
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.on('payment.failed', async (failRes: any) => {
          const recovered = await checkIntentPaidStatus(data.data.razorpay_order_id);
          if (recovered && finishPaidOrder(recovered, orderId)) {
            return;
          }
          idempotencyKeyRef.current = null;
          await resumeTimer();
          const desc = failRes?.error?.description || 'Payment failed at payment gateway.';
          setError(`${desc} Your order was not placed.`);
          setSubmitting(false);
        });
        rzp.open();
        return;
      }

      try {
        window.sessionStorage.setItem(
          `cafteria_receipt_preview_${orderId}`,
          JSON.stringify(data.data)
        );
      } catch {}

      if (paymentMethod === 'wallet' && (walletBalance ?? 0) < subtotal) {
        setError('Insufficient Cafeteria Wallet balance. Recharge your wallet or select Online Payment.');
        return;
      }

      if (paymentMethod === 'pay_later') {
        clearCart();
        router.replace(`/checkout/success/?order_id=${orderId}`);
        return;
      }

      clearCart();
      router.replace(`/checkout/success/?order_id=${orderId}`);
    } catch (err: any) {
      await resumeTimer();
      setError(err?.message || 'Network error occurred while creating order');
      setSubmitting(false);
    }
  };

  if (items.length === 0 && !submitting && !pendingTauriOrder) {
    return (
      <>
        <Header />
        <main className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#fafaf9] dark:bg-[#0d0e12] transition-colors duration-200">
          <div className="rounded-3xl border border-stone-200 dark:border-white/10 bg-white/80 dark:bg-[#161820]/80 backdrop-blur-xl p-8 max-w-sm w-full space-y-4 shadow-sm">
            <h1 className="text-xl font-bold text-stone-900 dark:text-white">Your Cart is Empty</h1>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Please add fresh dishes from the canteen menu to proceed with checkout.
            </p>
            <Link
              href="/menu"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#ff5e3a] px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-orange-600 transition"
            >
              <span>Explore Canteen Menu</span>
            </Link>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <main className="flex-1 py-8 px-4 sm:px-6 lg:px-8 bg-stone-50/50 dark:bg-[#0d0e12] pb-28 md:pb-12 transition-colors duration-200">
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="border-b border-stone-200 dark:border-white/10 pb-5">
            <Link
              href="/cart"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-[#ff5e3a] transition mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Cart</span>
            </Link>
            <h1 className="text-2xl font-black tracking-tight text-stone-900 dark:text-white">
              Review & Place Order
            </h1>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              Please verify your meal selection, payment method and pickup details
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-800 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 flex-shrink-0 text-rose-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {unavailableItems.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 flex-shrink-0 text-amber-600 mt-0.5" />
              <div>
                <span className="font-bold">Some items became unavailable: </span>
                <span>{unavailableItems.join(', ')}. Please return to cart and remove them.</span>
              </div>
            </div>
          )}

          <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161820]/80 backdrop-blur-xl p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-stone-100 dark:border-white/10 pb-3">
              <User className="h-4 w-4 text-[#ff5e3a]" />
              <h2 className="text-sm font-bold text-stone-900 dark:text-white">Pickup Customer Details</h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div>
                <span className="text-stone-400 dark:text-stone-400 font-medium">Customer Name</span>
                <p className="font-bold text-stone-900 dark:text-white mt-0.5">
                  {profile?.display_name || user?.user_metadata?.full_name || user?.email?.split('@')[0]}
                </p>
              </div>

              <div>
                <span className="text-stone-400 dark:text-stone-400 font-medium">Contact Email</span>
                <p className="font-bold text-stone-900 dark:text-white mt-0.5">{user?.email}</p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161820]/80 backdrop-blur-xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-white/10 pb-3">
              <h2 className="text-sm font-bold text-stone-900 dark:text-white">Order Summary</h2>
              <span className="text-xs text-stone-500 dark:text-stone-400 font-medium">{itemCount} items</span>
            </div>

            <div className="divide-y divide-stone-100 dark:divide-white/10">
              {items.map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-stone-900 dark:text-white">{item.quantity}x</span>
                    <span className="text-stone-700 dark:text-stone-200">{item.name}</span>
                  </div>
                  <span className="font-mono font-bold text-stone-900 dark:text-white">
                    ₹{((item.price * item.quantity) / 100).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-stone-200 dark:border-white/10 pt-3 space-y-1.5">
              <div className="flex justify-between items-center text-xs text-stone-500 dark:text-stone-400">
                <span>Subtotal</span>
                <span className="font-mono">₹{(subtotal / 100).toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center text-xs text-stone-500 dark:text-stone-400">
                <span>Canteen Service Fee</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">FREE (₹0.00)</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-dashed border-stone-200 dark:border-white/10">
                <span className="text-sm font-bold text-stone-900 dark:text-white">Total Payable</span>
                <span className="font-mono text-xl font-extrabold text-[#ff5e3a] tabular-nums">
                  ₹{(subtotal / 100).toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161820]/80 backdrop-blur-xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-white/10 pb-3">
              <h2 className="text-sm font-bold text-stone-900 dark:text-white">Select Payment Method</h2>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Checkout</span>
            </div>

            <div className="space-y-3">
              <label
                className={`relative flex items-start gap-3.5 rounded-2xl border p-4 cursor-pointer transition ${paymentMethod === 'razorpay'
                  ? 'border-[#ff5e3a] bg-orange-50/50 dark:bg-orange-950/20 ring-1 ring-[#ff5e3a]'
                  : 'border-stone-200 dark:border-white/10 hover:border-stone-300 dark:hover:border-white/20 bg-white dark:bg-white/[0.02]'
                  }`}
              >
                <input
                  type="radio"
                  name="payment_method"
                  value="razorpay"
                  checked={paymentMethod === 'razorpay'}
                  onChange={() => setPaymentMethod('razorpay')}
                  className="mt-1 h-4 w-4 text-[#ff5e3a] focus:ring-orange-500"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-[#ff5e3a]" />
                      <span className="text-xs font-bold text-stone-900 dark:text-white">Online Payment</span>
                      <span className="rounded bg-orange-100 dark:bg-orange-950/40 px-1.5 py-0.5 text-[10px] font-bold text-[#ff5e3a]">
                        Recommended
                      </span>
                    </div>
                  </div>
                </div>
              </label>

              <label
                className={`relative flex items-start gap-3.5 rounded-2xl border p-4 cursor-pointer transition ${paymentMethod === 'wallet'
                  ? 'border-[#ff5e3a] bg-orange-50/50 dark:bg-orange-950/20 ring-1 ring-[#ff5e3a]'
                  : 'border-stone-200 dark:border-white/10 hover:border-stone-300 dark:hover:border-white/20 bg-white dark:bg-white/[0.02]'
                  }`}
              >
                <input
                  type="radio"
                  name="payment_method"
                  value="wallet"
                  checked={paymentMethod === 'wallet'}
                  onChange={() => setPaymentMethod('wallet')}
                  className="mt-1 h-4 w-4 text-[#ff5e3a] focus:ring-orange-500"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Wallet className="h-4 w-4 text-[#ff5e3a]" />
                      <span className="text-xs font-bold text-stone-900 dark:text-white">Cafeteria Wallet</span>
                      <span className="rounded bg-emerald-100 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Zero Fee
                      </span>
                    </div>
                    <span className="font-mono text-xs font-extrabold text-stone-800 dark:text-stone-200 tabular-nums">
                      {loadingWallet ? '...' : `₹${(((walletBalance ?? 0) as number) / 100).toFixed(2)}`}
                    </span>
                  </div>
                  {!loadingWallet && walletBalance !== null && walletBalance < subtotal && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-rose-600 dark:text-rose-400">
                      <span>Insufficient wallet balance for ₹{(subtotal / 100).toFixed(2)}.</span>
                      <Link href="/wallet" className="font-bold text-[#ff5e3a] hover:underline whitespace-nowrap">
                        Recharge Wallet
                      </Link>
                    </div>
                  )}
                </div>
              </label>

              {isFacultyOrStaff && (
                <label
                  className={`relative flex items-start gap-3.5 rounded-2xl border p-4 cursor-pointer transition ${paymentMethod === 'pay_later'
                    ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20 ring-1 ring-indigo-500'
                    : 'border-stone-200 dark:border-white/10 hover:border-stone-300 dark:hover:border-white/20 bg-white dark:bg-white/[0.02]'
                    }`}
                >
                  <input
                    type="radio"
                    name="payment_method"
                    value="pay_later"
                    checked={paymentMethod === 'pay_later'}
                    onChange={() => setPaymentMethod('pay_later')}
                    className="mt-1 h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-indigo-600" />
                        <span className="text-xs font-bold text-stone-900 dark:text-white">Pay Later</span>
                        <span className="rounded bg-indigo-100 dark:bg-indigo-950/40 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:text-indigo-300">
                          Faculty Credit
                        </span>
                      </div>
                      {pendingPayLater > 0 && (
                        <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                          Pending: ₹{(pendingPayLater / 100).toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                </label>
              )}
            </div>
          </div>
          {pendingTauriOrder && (
            <div className="rounded-3xl border border-orange-200 dark:border-orange-500/30 bg-orange-50/90 dark:bg-orange-950/30 p-5 space-y-3 shadow-xs">
              <div className="flex items-start gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-[#ff5e3a] mt-0.5 flex-shrink-0" />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-stone-900 dark:text-white">
                    Waiting for Browser Payment Confirmation
                  </h2>
                  <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                    Complete payment{pendingTauriOrder.orderNumber ? ` for Order #${pendingTauriOrder.orderNumber}` : ''} in your system browser. This page updates automatically once verified.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => verifyPendingTauriOrder(pendingTauriOrder, undefined, true)}
                  disabled={checkingTauriPayment}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#ff5e3a] hover:bg-[#ff4b4b] px-4 py-2 text-xs font-bold text-white transition disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingTauriPayment ? 'animate-spin' : ''}`} />
                  <span>{checkingTauriPayment ? 'Checking...' : 'Check Payment Status'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openExternalPaymentUrl(pendingTauriOrder.payUrl)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 dark:border-white/15 bg-white dark:bg-white/5 px-4 py-2 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-white/10 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Re-open Payment</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const recovered = await cancelPendingPaymentIntent(pendingTauriOrder.razorpayOrderId);
                    if (recovered && finishPaidOrder(recovered)) {
                      return;
                    }
                    await resumeTimer();
                    clearPendingTauriPayment('order');
                    setPendingTauriOrder(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                >
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          )}

          <button
            onClick={handlePlaceOrder}
            disabled={
              submitting ||
              validating ||
              unavailableItems.length > 0 ||
              Boolean(pendingTauriOrder) ||
              (paymentMethod === 'wallet' && (loadingWallet || (walletBalance ?? 0) < subtotal))
            }
            className="w-full inline-flex items-center justify-center gap-2 rounded-full py-4 text-xs font-black uppercase tracking-wider text-white shadow-xl transition active:scale-95 disabled:opacity-50 disabled:pointer-events-none bg-[#ff5e3a] hover:bg-[#ff4b4b] shadow-orange-500/25"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Processing Order...</span>
              </>
            ) : paymentMethod === 'razorpay' ? (
              <>
                <span>Pay ₹{(subtotal / 100).toFixed(2)}</span>
              </>
            ) : paymentMethod === 'wallet' ? (
              <>
                <span>Pay ₹{(subtotal / 100).toFixed(2)} from Wallet</span>
              </>
            ) : (
              <>
                <span>Confirm Order</span>
              </>
            )}
          </button>
        </div>
      </main>
      <Footer />
    </>
  );
}
