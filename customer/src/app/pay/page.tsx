'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, CheckCircle2, ExternalLink, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { loadRazorpayScript } from '../../lib/razorpay';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

function PayContent() {
  const q = useSearchParams();
  const key = q.get('key') || '';
  const razorpayOrderId = q.get('rzp_order') || '';
  const orderId = q.get('order') || q.get('order_id') || '';
  const amount = q.get('amount') || '';
  const orderNumber = q.get('order_number') || '';
  const rawType = q.get('type');
  const paymentType =
    rawType === 'settlement'
      ? 'settlement'
      : rawType === 'wallet_topup'
        ? 'wallet_topup'
        : 'order';
  const source = q.get('source') || 'app';
  const name = q.get('name') || '';
  const email = q.get('email') || '';
  const contact = q.get('contact') || '';
  const statusParam = q.get('status');
  const reasonParam = q.get('reason') || '';

  const [launching, setLaunching] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const autoLaunchedRef = useRef(false);

  const effectiveStatus: 'success' | 'failed' | 'launching' = useMemo(() => {
    if (statusParam === 'success') return 'success';
    if (statusParam === 'failed' || localError) return 'failed';
    return 'launching';
  }, [statusParam, localError]);

  const appReturnUrl = useMemo(() => {
    const returnParams = new URLSearchParams({
      status: effectiveStatus === 'success' ? 'success' : 'failed',
      type: paymentType,
    });
    if (orderId) returnParams.set('order_id', orderId);
    if (razorpayOrderId) returnParams.set('rzp_order', razorpayOrderId);
    const reasonText = localError || reasonParam;
    if (reasonText && effectiveStatus !== 'success') returnParams.set('reason', reasonText);
    return `cafeteria://payment?${returnParams.toString()}`;
  }, [effectiveStatus, paymentType, orderId, razorpayOrderId, localError, reasonParam]);

  const launchRazorpay = useCallback(async () => {
    if (!key || !razorpayOrderId) {
      setLocalError('Missing payment session details. Please return to the app and retry checkout.');
      return;
    }

    setLocalError(null);
    setLaunching(true);

    const scriptReady = await loadRazorpayScript();
    if (!scriptReady || !(window as any).Razorpay) {
      setLaunching(false);
      setLocalError('Unable to load Razorpay Checkout. Check your connection and tap Retry.');
      return;
    }

    const callbackParams = new URLSearchParams({
      type: paymentType,
      source,
    });
    if (orderId) callbackParams.set('order_id', orderId);
    if (razorpayOrderId) callbackParams.set('rzp_order', razorpayOrderId);

    const options: Record<string, any> = {
      key,
      currency: 'INR',
      name: 'Cafeteria CEV',
      description:
        paymentType === 'settlement'
          ? 'Pay Later Faculty Dues Settlement'
          : paymentType === 'wallet_topup'
            ? 'Cafeteria Wallet Recharge'
            : orderNumber
              ? `Takeaway Order #${orderNumber}`
              : 'Cafeteria CEV Order',
      order_id: razorpayOrderId,
      redirect: true,
      callback_url: `${API_BASE_URL}/api/v1/orders/razorpay-callback?${callbackParams.toString()}`,
      prefill: {
        name,
        email,
        contact,
      },
      theme: {
        color: '#ff5e3a',
      },
      modal: {
        ondismiss: () => {
          setLaunching(false);
          setLocalError('Payment cancelled. Your order was not placed.');
        },
      },
    };

    if (amount && Number(amount) > 0) {
      options.amount = Number(amount);
    }

    const rzp = new (window as any).Razorpay(options);
    rzp.on('payment.failed', (failRes: any) => {
      setLaunching(false);
      const desc = failRes?.error?.description || 'Payment failed or was declined.';
      setLocalError(`${desc} Your order was not placed.`);
    });
    rzp.open();
  }, [key, razorpayOrderId, orderId, amount, orderNumber, paymentType, source, name, email, contact]);

  useEffect(() => {
    if (statusParam) return;
    if (autoLaunchedRef.current) return;
    autoLaunchedRef.current = true;
    launchRazorpay();
  }, [statusParam, launchRazorpay]);

  if (effectiveStatus === 'success') {
    return (
      <div className="w-full max-w-md rounded-3xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-[#161822] p-8 shadow-xl text-center space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-black text-stone-900 dark:text-white">Payment Confirmed</h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
            {paymentType === 'settlement'
            ? 'Your Pay Later dues settlement is verified. Return to Cafeteria CEV to view your updated balance.'
            : paymentType === 'wallet_topup'
              ? 'Your wallet recharge payment is authorized. Return to Cafeteria CEV to see the credited balance.'
              : 'Your payment is verified and your kitchen order is placed. Return to Cafeteria CEV to view your QR pass.'}
          </p>
        </div>

        <a
          href={appReturnUrl}
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff5e3a] to-[#ff7844] py-3.5 px-5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-orange-500/25 hover:opacity-95 active:scale-95 transition"
        >
          <ExternalLink className="h-4 w-4" />
          <span>Return to Cafeteria CEV</span>
        </a>

        <p className="text-[11px] text-stone-400 dark:text-stone-500">
          If you switch back manually, your app updates automatically within a moment.
        </p>
      </div>
    );
  }

  if (effectiveStatus === 'failed') {
    return (
      <div className="w-full max-w-md rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#161822] p-8 shadow-xl text-center space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-9 w-9" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-black text-stone-900 dark:text-white">Payment Not Completed</h1>
          <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
            {localError || reasonParam || 'The payment could not be completed. Please retry or return to the app.'}
          </p>
        </div>

        <div className="space-y-2.5">
          {key && razorpayOrderId && (
            <button
              type="button"
              onClick={launchRazorpay}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff5e3a] to-[#ff7844] py-3.5 px-5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-orange-500/25 hover:opacity-95 active:scale-95 transition"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Retry Payment</span>
            </button>
          )}

          <a
            href={appReturnUrl}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-white/5 py-3 px-5 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-white/10 transition"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Return to Cafeteria CEV</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-3xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#161822] p-8 shadow-xl text-center space-y-5">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 dark:bg-orange-500/20 text-[#ff5e3a]">
        <Loader2 className="h-7 w-7 animate-spin" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-lg font-black text-stone-900 dark:text-white">Opening Secure Payment</h1>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          {orderNumber ? `Order #${orderNumber} · ` : ''}Complete payment in Razorpay and return to Cafeteria CEV.
        </p>
      </div>

      <div className="space-y-2.5 pt-1">
        <button
          type="button"
          onClick={launchRazorpay}
          disabled={launching}
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff5e3a] to-[#ff7844] py-3 px-5 text-xs font-black uppercase tracking-wider text-white shadow-md shadow-orange-500/25 hover:opacity-95 active:scale-95 transition disabled:opacity-60"
        >
          <ShieldCheck className="h-4 w-4" />
          <span>{launching ? 'Launching Razorpay...' : 'Open Payment Window'}</span>
        </button>

        <Link
          href="/checkout"
          className="block text-[11px] font-semibold text-stone-400 hover:text-[#ff5e3a] transition"
        >
          Back to Web Checkout
        </Link>
      </div>
    </div>
  );
}

export default function PayPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-5 bg-[#fafaf9] dark:bg-[#0d0e12]">
      <Suspense
        fallback={
          <div className="flex flex-col items-center gap-3 text-stone-500 dark:text-stone-400">
            <Loader2 className="h-7 w-7 animate-spin text-[#ff5e3a]" />
            <p className="text-xs font-semibold">Loading secure checkout...</p>
          </div>
        }
      >
        <PayContent />
      </Suspense>
    </main>
  );
}
