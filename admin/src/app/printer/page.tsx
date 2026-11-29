'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { AdminSidebar } from '../../components/AdminSidebar';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { loadPrinterSettings, type PrinterSettingsConfig } from '../../lib/printerSettings';
import {
  Printer,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Receipt,
  Check,
} from 'lucide-react';

interface PrintedBill {
  id: string;
  order_number: string;
  total: number;
  customer_name: string;
  timestamp: string;
  items_count: number;
  payment_status: string;
  payment_method: string;
}

interface ReceiptDetails {
  id?: string;
  receipt_id?: string;
  order_id?: string;
  order_number: string;
  order_stage: string;
  created_at: string;
  paid_at?: string | null;
  collected_at?: string | null;
  subtotal?: number;
  total?: number;
  payment_method?: string;
  payment_status?: string;
  customer?: {
    id?: string;
    display_name?: string;
    name?: string;
    account_type?: string;
  };
  canteen?: {
    name?: string;
    campus?: string;
    notice?: string;
  };
  items?: Array<{
    id?: string;
    item_name?: string;
    name?: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  financials?: {
    subtotal?: number;
    tax?: number;
    total?: number;
    payment_method?: string;
    payment_status?: string;
  };
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export default function PrinterKioskPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, loading: authLoading, session, canScanQr } = useAdminAuth();

  const [scanToken, setScanToken] = useState('');
  const [processing, setProcessing] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptDetails | null>(null);
  const [recentBills, setRecentBills] = useState<PrintedBill[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [settings, setSettings] = useState<PrinterSettingsConfig>(loadPrinterSettings);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.push('/login');
      } else if (isUnauthorized || !canScanQr) {
        router.push('/unauthorized');
      }
    }
  }, [adminUser, isUnauthorized, canScanQr, authLoading, router]);

  useEffect(() => {
    const sync = () => setSettings(loadPrinterSettings());
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (settings.autoFocusScanner && inputRef.current) {
      inputRef.current.focus();
    }
  }, [processing, activeReceipt, settings.autoFocusScanner]);

  const handleScanSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const token = scanToken.trim().replace(/^#/, '');
    if (!token || !session?.access_token || processing) return;

    setProcessing(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const collectRes = await fetch(`${API_BASE_URL}/api/v1/admin/orders/collect-qr`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ qr_token: token }),
      });

      const collectJson = await collectRes.json();

      if (!collectRes.ok || !collectJson.success) {
        throw new Error(collectJson.error?.message || 'Failed to verify and collect QR order');
      }

      const orderData = collectJson.data?.order || collectJson.data;
      const orderId = orderData?.id;

      if (!orderId) {
        throw new Error('Order verification succeeded but order identifier is missing');
      }

      const receiptRes = await fetch(`${API_BASE_URL}/api/v1/admin/orders/${orderId}/receipt`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      const receiptJson = await receiptRes.json();
      let resolvedReceipt: ReceiptDetails | null = null;

      if (receiptRes.ok && receiptJson.success && receiptJson.data) {
        resolvedReceipt = receiptJson.data as ReceiptDetails;
      } else {
        resolvedReceipt = {
          id: orderId,
          order_id: orderId,
          order_number: orderData.order_number || token,
          order_stage: orderData.order_stage || 'COLLECTED',
          created_at: orderData.created_at || new Date().toISOString(),
          collected_at: orderData.collected_at || new Date().toISOString(),
          subtotal: orderData.subtotal ?? orderData.total ?? 0,
          total: orderData.total ?? 0,
          payment_method: orderData.payment_method || 'razorpay',
          payment_status: orderData.payment_status || 'unpaid',
          customer: {
            display_name: orderData.customer_name || 'Customer',
            account_type: orderData.customer_account_type || 'student',
          },
          canteen: {
            name: 'Cafteria College Canteen',
            campus: 'Campus Main Facility',
          },
          items: Array.isArray(orderData.items) ? orderData.items : [],
        };
      }

      if (resolvedReceipt) {
        const totalAmount = resolvedReceipt.financials?.total ?? resolvedReceipt.total ?? 0;
        const paymentMethod = resolvedReceipt.financials?.payment_method ?? resolvedReceipt.payment_method ?? 'razorpay';
        const paymentStatus = resolvedReceipt.financials?.payment_status ?? resolvedReceipt.payment_status ?? 'paid';
        const customerName = resolvedReceipt.customer?.display_name || resolvedReceipt.customer?.name || 'Customer';
        const receiptItems = Array.isArray(resolvedReceipt.items) ? resolvedReceipt.items : [];

        setActiveReceipt(resolvedReceipt);

        const newBill: PrintedBill = {
          id: resolvedReceipt.id || resolvedReceipt.order_id || orderId,
          order_number: resolvedReceipt.order_number,
          total: totalAmount,
          customer_name: customerName,
          timestamp: new Date().toLocaleTimeString(),
          items_count: receiptItems.length,
          payment_status: paymentStatus,
          payment_method: paymentMethod,
        };

        setRecentBills((prev) => [newBill, ...prev.slice(0, 19)]);
        setStatusMessage(`Order #${resolvedReceipt.order_number} verified and collected successfully`);

        if (settings.autoPrint) {
          setTimeout(() => {
            window.print();
          }, 300);
        }
      }

      setScanToken('');
    } catch (err: any) {
      setErrorMessage(err.message || 'Error communicating with collection terminal');
    } finally {
      setProcessing(false);
      if (settings.autoFocusScanner && inputRef.current) {
        inputRef.current.focus();
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#252525] flex flex-col md:flex-row select-none">
      <style>{`
        @media print {
          @page {
            size: 76.2mm auto;
            margin: ${settings.printMarginMm}mm;
          }
          body {
            width: 76.2mm;
            margin: 0 auto;
            background: #ffffff !important;
          }
        }
      `}</style>
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-6 pb-20 md:py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full print:p-0 print:max-w-[76.2mm] print:w-[76.2mm]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-[#EEEEEE] gap-4 print:hidden">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-[#252525] tracking-tight">
                  Printer Dashboard
                </h1>
              </div>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 print:mt-0 print:block">
            <div className="lg:col-span-7 space-y-6 print:hidden">
              <div className="rounded-3xl bg-white border border-[#EEEEEE] p-6 shadow-xs">
                <div className="flex items-center justify-between pb-4 border-b border-[#EEEEEE]">
                  <h2 className="text-sm font-bold text-[#252525] flex items-center gap-2">
                    <span>Manual Printer</span>
                  </h2>
                </div>

                <form onSubmit={handleScanSubmit} className="mt-6 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#666666] mb-2 uppercase tracking-wider text-[10px]">
                      Order ID
                    </label>
                    <input
                      ref={inputRef}
                      type="text"
                      value={scanToken}
                      onChange={(e) => setScanToken(e.target.value)}
                      placeholder="Type the order id"
                      disabled={processing}
                      className="w-full text-base sm:text-lg font-mono px-4 py-3.5 rounded-full bg-[#FAFAFA] border-2 border-[#EEEEEE] focus:border-[#F47721] focus:bg-white focus:outline-none transition-all shadow-inner"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={processing || !scanToken.trim()}
                    className="w-full flex items-center justify-center gap-2 py-3.5 rounded-full bg-[#F47721] hover:bg-[#E06310] text-white font-bold text-sm shadow-md shadow-[#F47721]/20 transition-all active:scale-[0.99] disabled:opacity-50"
                  >
                    {processing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Processing..</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-4 w-4 stroke-[3]" />
                        <span>Verify</span>
                      </>
                    )}
                  </button>
                </form>

                {statusMessage && (
                  <div className="mt-4 p-4 rounded-2xl bg-green-50 border border-green-200 flex items-center gap-3 text-xs font-semibold text-[#269B62]">
                    <CheckCircle2 className="h-5 w-5 flex-shrink-0" />
                    <span>{statusMessage}</span>
                  </div>
                )}

                {errorMessage && (
                  <div className="mt-4 p-4 rounded-2xl bg-red-50 border border-red-200 flex items-center gap-3 text-xs font-semibold text-[#D94A43]">
                    <AlertCircle className="h-5 w-5 flex-shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}
              </div>

              <div className="rounded-3xl bg-white border border-[#EEEEEE] p-6 shadow-xs">
                <h2 className="text-sm font-bold text-[#252525] pb-4 border-b border-[#EEEEEE] flex items-center justify-between">
                  <span>Recent Prints</span>
                  <span className="text-xs font-normal text-[#888888]">{recentBills.length} printed today</span>
                </h2>

                <div className="mt-4 divide-y divide-[#EEEEEE] max-h-64 overflow-y-auto no-scrollbar">
                  {recentBills.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#888888]">
                      No orders scanned or bills printed in this session yet.
                    </div>
                  ) : (
                    recentBills.map((bill) => (
                      <div key={bill.id + bill.timestamp} className="py-3 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-[#252525]">#{bill.order_number}</span>
                          <span className="ml-2 text-[#888888]">{bill.customer_name}</span>
                          <div className="text-[10px] text-[#888888] mt-0.5">
                            {bill.items_count} items • {bill.timestamp}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-bold text-[#252525]">₹{(bill.total / 100).toFixed(2)}</span>
                          <span className={`block text-[10px] font-semibold ${bill.payment_status === 'paid' ? 'text-[#269B62]' : 'text-[#F47721]'}`}>
                            {bill.payment_status === 'paid' ? 'COLLECTED' : 'COLLECTED • PAY LATER'}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 print:col-span-12">
              <div className="sticky top-20 rounded-3xl bg-white border border-[#EEEEEE] p-6 shadow-sm print:static print:border-none print:shadow-none print:p-0">
                <div className="flex items-center justify-between pb-4 border-b border-[#EEEEEE] print:hidden">
                  <h2 className="text-sm font-bold text-[#252525] flex items-center gap-2">
                    <span>Bill Preview ({settings.paperWidthMm}mm)</span>
                  </h2>
                  {activeReceipt && (
                    <button
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold hover:bg-blue-100 transition shadow-xs"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Print ({settings.copies}x)</span>
                    </button>
                  )}
                </div>

                {activeReceipt ? (() => {
                  const activeTotal = activeReceipt.financials?.total ?? activeReceipt.total ?? 0;
                  const activePaymentMethod = activeReceipt.financials?.payment_method ?? activeReceipt.payment_method ?? 'razorpay';
                  const activePaymentStatus = (activeReceipt.financials?.payment_status ?? activeReceipt.payment_status ?? 'paid').toLowerCase();
                  const isPaid = activePaymentStatus === 'paid';
                  const activeItems = Array.isArray(activeReceipt.items) ? activeReceipt.items : [];
                  const customerName = activeReceipt.customer?.display_name || activeReceipt.customer?.name || 'Customer';
                  const accountType = activeReceipt.customer?.account_type || 'student';
                  const canteenName = activeReceipt.canteen?.name || 'Cafteria College Canteen';
                  const canteenCampus = activeReceipt.canteen?.campus || 'Campus Main Facility';
                  const timeSource = activeReceipt.collected_at || activeReceipt.created_at || new Date().toISOString();

                  return (
                    <div className="mt-6 w-full max-w-[76.2mm] mx-auto p-4 rounded-2xl bg-[#FAFAFA] border border-[#EEEEEE] font-mono text-[11px] text-[#252525] print:mt-0 print:w-[76.2mm] print:max-w-[76.2mm] print:p-2 print:border-none print:bg-white print:m-0 space-y-3">
                      <div className="text-center pb-2.5 border-b border-dashed border-[#CCCCCC]">
                        <h3 className="font-black text-sm uppercase tracking-wider">{canteenName}</h3>
                        <p className="text-[10px] text-[#666666]">{canteenCampus}</p>
                        <p className="text-[9px] text-[#888888] mt-1">Official Collection Receipt</p>
                      </div>

                      <div className="text-[10px] space-y-1 pb-2.5 border-b border-dashed border-[#CCCCCC]">
                        <div className="flex justify-between">
                          <span className="text-[#666666]">Order #:</span>
                          <span className="font-bold">{activeReceipt.order_number}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#666666]">Diner:</span>
                          <span>{customerName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#666666]">Type:</span>
                          <span className="capitalize">{accountType}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#666666]">Time:</span>
                          <span>{new Date(timeSource).toLocaleTimeString()}</span>
                        </div>
                      </div>

                      <div className="space-y-1.5 pb-2.5 border-b border-dashed border-[#CCCCCC]">
                        <div className="flex justify-between text-[9px] text-[#888888] font-bold uppercase">
                          <span>Item</span>
                          <span>Qty x Price</span>
                          <span>Total</span>
                        </div>
                        {activeItems.map((it, idx) => (
                          <div key={it.id || idx} className="flex justify-between text-[10px]">
                            <span className="max-w-[110px] truncate">{it.item_name || it.name || 'Item'}</span>
                            <span className="text-[#666666]">
                              {it.quantity} x ₹{(it.unit_price / 100).toFixed(0)}
                            </span>
                            <span className="font-bold">₹{(it.line_total / 100).toFixed(2)}</span>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-1 pt-1 text-xs">
                        <div className="flex justify-between font-black text-sm">
                          <span>{isPaid ? 'TOTAL PAID:' : 'TOTAL (PAY LATER):'}</span>
                          <span>₹{(activeTotal / 100).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-[9px] text-[#666666]">
                          <span>Payment Method:</span>
                          <span className="uppercase font-bold">
                            {activePaymentMethod === 'pay_later' ? 'PAY LATER (STAFF)' : activePaymentMethod}
                          </span>
                        </div>
                        <div className="flex justify-between text-[9px] text-[#666666]">
                          <span>Payment Status:</span>
                          <span className={`font-bold uppercase ${isPaid ? 'text-[#269B62]' : 'text-[#F47721]'}`}>
                            {activePaymentStatus}
                          </span>
                        </div>
                        <div className="flex justify-between text-[9px] text-[#666666]">
                          <span>Order Status:</span>
                          <span className="font-bold text-[#269B62]">{activeReceipt.order_stage || 'COLLECTED'}</span>
                        </div>
                      </div>

                      <div className="text-center pt-2 text-[9px] text-[#888888] border-t border-dashed border-[#CCCCCC]">
                        {settings.footerNotice}
                      </div>
                    </div>
                  );
                })() : (
                  <div className="mt-8 py-16 text-center space-y-3 print:hidden">
                    <Receipt className="h-10 w-10 text-[#CCCCCC] mx-auto" />
                    <p className="text-xs text-[#888888]">
                      Scan a customer QR code to view and print the 3-inch (76.2mm) thermal receipt.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
        <div className="print:hidden">
          <Footer />
        </div>
      </div>
    </div>
  );
}
