'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Header } from '../../../components/Header';
import { Footer } from '../../../components/Footer';
import { useAuth } from '../../../context/AuthContext';
import { useStoreStatus } from '../../../context/StoreStatusContext';
import { QRCodeSvg } from '../../../components/QRCodeSvg';
import { isOrderQrExpired, formatCutoffTimeLabel, type QrExpiryConfig } from '../../../lib/orderExpiry';
import {
  Printer,
  ArrowLeft,
  AlertCircle,
} from 'lucide-react';

interface ReceiptItem {
  id: string;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

interface ReceiptData {
  id: string;
  order_number: string;
  created_at: string;
  paid_at: string | null;
  payment_method: string;
  payment_status: string;
  order_status?: string;
  order_stage?: 'ORDER_PLACED' | 'COLLECTED';
  subtotal: number;
  total: number;
  qr_verification_token: string | null;
  collected_at: string | null;
  is_expired?: boolean;
  server_now?: string;
  qr_expiry_config?: QrExpiryConfig;
  customer: {
    id: string;
    display_name: string;
    email: string | null;
    account_type: string;
  };
  items: ReceiptItem[];
  canteen: {
    name: string;
    campus: string;
    address: string;
    notice: string;
  };
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

function ReceiptContent() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get('id');
  const { session, loading: authLoading } = useAuth();
  const { qrExpiryConfig } = useStoreStatus();

  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadReceipt() {
      if (!orderId || !session?.access_token) return;

      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/orders/${orderId}/receipt`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error?.message || 'Failed to retrieve order receipt');
        }
        setReceipt(data.data);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error loading receipt';
        setError(msg);
      } finally {
        setLoading(false);
      }
    }

    if (!authLoading) {
      if (session && orderId) {
        loadReceipt();
      } else {
        setLoading(false);
      }
    }
  }, [session, orderId, authLoading]);

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  if (loading || authLoading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-6 space-y-4">
        <div className="h-12 w-full rounded-full bg-stone-200/80 dark:bg-white/10 animate-pulse" />
        <div className="h-96 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-6 space-y-4 animate-pulse">
          <div className="mx-auto h-14 w-14 rounded-full bg-stone-200 dark:bg-white/10" />
          <div className="mx-auto h-5 w-40 rounded-full bg-stone-200 dark:bg-white/10" />
          <div className="h-px bg-stone-100 dark:bg-white/10" />
          <div className="h-24 w-full rounded-2xl bg-stone-100 dark:bg-white/5" />
          <div className="mx-auto h-40 w-40 rounded-2xl bg-stone-200 dark:bg-white/10" />
        </div>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#161822] p-8 text-center shadow-xs space-y-4 my-12">
        <AlertCircle className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-400" />
        <h2 className="text-base font-bold text-stone-900 dark:text-white">Receipt Not Found</h2>
        <p className="text-xs text-stone-500 dark:text-stone-400">{error || 'Could not load receipt for this order.'}</p>
        <Link
          href="/orders"
          className="inline-block rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-orange-500/20 hover:opacity-95 transition-all duration-200 active:scale-95"
        >
          Back to Orders
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl print:max-w-[80mm] print:w-[80mm] print:mx-0 space-y-6 print:space-y-0">
      <style>{`
        @page {
          size: 80mm auto;
          margin: 0mm;
        }
        @media print {
          html, body {
            width: 80mm !important;
            min-width: 80mm !important;
            max-width: 80mm !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
          }
          * {
            color: #000000 !important;
            border-color: #000000 !important;
          }
        }
      `}</style>
      <div className="flex items-center justify-between rounded-full border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-2 pl-3 pr-2 shadow-xs print:hidden">
        <Link
          href={`/orders/track/?id=${receipt.id}`}
          className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200 hover:text-[#ff5e3a] transition"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-100 dark:bg-white/10 text-stone-800 dark:text-white">
            <ArrowLeft className="h-4 w-4" />
          </span>
          <span>Back to Order</span>
        </Link>

        <button
          onClick={handlePrint}
          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 transition-all duration-200 active:scale-95"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print</span>
        </button>
      </div>

      <div className="rounded-3xl border border-stone-300 dark:border-white/10 bg-white dark:bg-[#161822] p-8 shadow-sm print:border-none print:shadow-none print:p-2 print:pb-[12mm] print:bg-white print:text-black print:w-[74mm] print:max-w-[74mm] print:mx-0 print:space-y-3 space-y-6 text-stone-900 dark:text-stone-100 font-sans">
        <div className="border-b border-stone-200 dark:border-white/10 pb-6 print:pb-3 text-center space-y-2 print:space-y-1">
          <img src="/logo/logo_bl.svg" alt="icon" loading="eager" decoding="sync" className="h-16 print:h-10 w-full object-contain dark:invert print:invert-0" />
          <h1 className="text-xl print:text-sm font-extrabold tracking-tight text-[#252525] dark:text-white print:text-black uppercase">
            Cafeteria CEV
          </h1>
          <div className="inline-block rounded-full bg-emerald-100 dark:bg-emerald-950/40 px-3 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider print:border print:border-emerald-800">
            Cafeteria Receipt
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs border-b border-stone-200 dark:border-white/10 pb-4">
          <div>
            <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
              Token No.
            </span>
            <span className="font-mono text-base font-extrabold text-[#000000] dark:text-white print:text-black">
              {receipt.order_number}
            </span>
          </div>

          <div className="text-right">
            <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
              Order Date & Time
            </span>
            <span className="font-semibold text-stone-800 dark:text-stone-200">
              {new Date(receipt.created_at).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          </div>

          <div>
            <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
              Billed To
            </span>
            <p className="font-bold text-stone-900 dark:text-white">{receipt.customer.display_name}</p>
          </div>

          <div className="text-right">
            <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
              Payment & Order Stage
            </span>
            <p className="font-bold text-emerald-700 dark:text-emerald-400 uppercase">
              {receipt.payment_status} • {receipt.payment_method === 'wallet' ? 'WALLET' : receipt.payment_method === 'pay_later' ? 'PAY LATER' : 'ONLINE'} • {receipt.order_stage || receipt.order_status || 'ORDER_PLACED'}
            </p>
            {receipt.paid_at && (
              <p className="text-[10px] text-stone-400 dark:text-stone-400">
                Paid: {new Date(receipt.paid_at).toLocaleTimeString('en-IN')}
              </p>
            )}
            {receipt.collected_at && (
              <p className="text-[10px] font-semibold text-stone-600 dark:text-stone-300">
                Collected: {new Date(receipt.collected_at).toLocaleTimeString('en-IN')}
              </p>
            )}
          </div>
        </div>

        <div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200 dark:border-white/10 text-[10px] uppercase font-bold text-stone-500 dark:text-stone-400 tracking-wider">
                <th className="py-2">Item</th>
                <th className="py-2 text-center">Qty</th>
                <th className="py-2 text-right">Price</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-white/5">
              {receipt.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 font-semibold text-stone-900 dark:text-stone-100">{item.item_name}</td>
                  <td className="py-2.5 text-center font-mono font-bold text-stone-700 dark:text-stone-300">
                    {item.quantity}
                  </td>
                  <td className="py-2.5 text-right font-mono text-stone-600 dark:text-stone-400">
                    ₹{(item.unit_price / 100).toFixed(2)}
                  </td>
                  <td className="py-2.5 text-right font-mono font-bold text-stone-900 dark:text-white tabular-nums">
                    ₹{(item.line_total / 100).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t-2 border-stone-900 dark:border-white/20 pt-4 space-y-1.5 text-xs">
          <div className="flex justify-between text-stone-600 dark:text-stone-400">
            <span>Subtotal</span>
            <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-white">
              ₹{(receipt.subtotal / 100).toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between text-stone-600 dark:text-stone-400">
            <span>SGST / CGST</span>
            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">₹0.00</span>
          </div>
          <div className="flex justify-between items-baseline border-t border-stone-200 dark:border-white/10 pt-2 text-sm font-extrabold text-stone-900 dark:text-white">
            <span>Grand Total</span>
            <span className="font-mono text-xl tabular-nums text-[#ff5e3a] font-black">
              ₹{(receipt.total / 100).toFixed(2)}
            </span>
          </div>
        </div>

        {(receipt.qr_verification_token || receipt.order_number) && (
          receipt.order_stage === 'COLLECTED' || receipt.collected_at ? (
            <div className="border-t border-dashed border-stone-300 dark:border-white/15 pt-6 text-center space-y-2">
              <div className="inline-block rounded-xl border-2 border-stone-800 dark:border-white/30 px-4 py-1.5 text-xs font-black uppercase tracking-widest text-stone-900 dark:text-white">
                Order Collected
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                This receipt has been collected and the QR verification token is permanently expired.
              </p>
              {receipt.collected_at && (
                <p className="font-mono text-[10px] text-stone-400">
                  Collected on: {new Date(receipt.collected_at).toLocaleString('en-IN')}
                </p>
              )}
            </div>
          ) : (() => {
            const activeExpiryConfig = receipt.qr_expiry_config || qrExpiryConfig;
            const referenceNow = receipt.server_now ? new Date(receipt.server_now) : new Date();
            const receiptExpired =
              receipt.is_expired !== undefined
                ? Boolean(receipt.is_expired)
                : isOrderQrExpired(receipt.created_at, referenceNow, activeExpiryConfig);
            return receiptExpired;
          })() ? (
            <div className="border-t border-dashed border-stone-300 dark:border-white/15 pt-6 print:pt-3 text-center space-y-2">
              <div className="inline-block rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/20 px-4 py-1.5 text-xs font-black uppercase tracking-widest text-rose-600 dark:text-rose-400">
                QR Expired
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                {(receipt.qr_expiry_config || qrExpiryConfig).mode === 'duration_hours'
                  ? `This meal collection pass expired after ${(receipt.qr_expiry_config || qrExpiryConfig).duration_hours} hours.`
                  : `This meal collection pass expired at ${formatCutoffTimeLabel((receipt.qr_expiry_config || qrExpiryConfig).cutoff_time)} on the order date.`}
              </p>
            </div>
          ) : (
            <div className="border-t border-dashed border-stone-300 dark:border-white/15 pt-6 text-center space-y-3">
              <p className="text-[11px] font-bold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                Qr Code
              </p>
              <div className="flex justify-center">
                <div className="bg-white p-3 rounded-2xl inline-block shadow-sm">
                  <QRCodeSvg value={receipt.order_number || receipt.qr_verification_token || ''} size={150} />
                </div>
              </div>
              <div>
                <span className="text-[10px] text-stone-400">Order ID:</span>
                <p className="font-mono text-xs font-extrabold text-stone-800 dark:text-stone-200 tracking-wider">
                  {receipt.order_number || receipt.qr_verification_token}
                </p>
              </div>
            </div>
          )
        )}

        <div className="border-t border-stone-200 dark:border-white/10 pt-4 text-center space-y-1 text-[10px] text-stone-500 dark:text-stone-400">
          <p className="font-bold text-stone-700 dark:text-stone-300">{receipt.canteen.notice}</p>
          <p className="font-semibold text-rose-600 dark:text-rose-400">Strict No-Refund Policy: Takeaway meals are prepared freshly upon confirmation and cannot be cancelled or refunded.</p>
          <p>Thank you for dining at Cafeteria CEV! Please retain this bill for collection.</p>
        </div>
      </div>
    </div>
  );
}

export default function CustomerReceiptPage() {
  return (
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-[#0d0e12]">
      <div className="print:hidden">
        <Header />
      </div>
      <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-[calc(1.25rem+var(--tauri-safe-top,0px))] md:py-10 print:p-0 print:m-0 pb-28 md:pb-12">
        <Suspense
          fallback={
            <div className="mx-auto max-w-2xl px-4 py-6">
              <div className="h-96 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] animate-pulse" />
            </div>
          }
        >
          <ReceiptContent />
        </Suspense>
      </main>
      <div className="print:hidden">
        <Footer />
      </div>
    </div>
  );
}
