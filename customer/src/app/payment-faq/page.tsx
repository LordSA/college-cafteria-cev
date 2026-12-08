'use client';

import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { HelpCircle, ShieldAlert, CreditCard, QrCode, Clock, ArrowLeft, ChevronRight } from 'lucide-react';

const FAQS = [
  {
    q: 'What payment methods are accepted?',
    a: 'You can pay online using UPI (GPay, PhonePe, Paytm), debit/credit cards, netbanking, or wallets via Razorpay. Verified Faculty accounts also have the option to place orders using Faculty Pay Later.',
  },
  {
    q: 'Can I cancel my order or get a refund after paying?',
    a: 'No. Once an order is paid or confirmed via Faculty Pay Later, stock is immediately committed for Counter #1 pickup. Strictly no cancellations or refunds are supported.',
  },
  {
    q: 'Why does my cart have a 5-minute countdown?',
    a: 'Live items added to your cart are temporarily reserved for 5 minutes so another user does not buy the same portion while you check out. If the timer ends, items automatically return to stock.',
  },
  {
    q: 'My bank account was debited, but the order did not appear. What should I do?',
    a: 'Do not place a duplicate payment right away. Check your Orders page after a minute for signature verification, and if it still has not appeared, submit your Razorpay payment ID through the Support & Feedback Desk or visit Counter #1.',
  },
  {
    q: 'How do I collect my order at the canteen?',
    a: 'Open your active order receipt and show the QR Collection Pass at Counter #1. Staff or the kiosk terminal will scan the QR code and mark your order as Collected.',
  },
  {
    q: 'Do QR Collection Passes expire?',
    a: 'Yes. QR passes are single-use and valid only until the canteen operating validity / expiration window configured for that order. Collect your items promptly once your order is placed.',
  },
];

export default function PaymentFaqPage() {
  return (
    <>
      <Header />
      <main className="min-h-screen bg-[#fafaf9] dark:bg-[#0d0e12] pb-32 md:pb-16 transition-colors duration-200">
        <div className="bg-gradient-to-br from-[#ff5e3a] via-[#ff7043] to-[#ffa040] pt-8 pb-12 sm:pt-10 sm:pb-14 px-4 sm:px-6 lg:px-8 text-white rounded-b-[2rem] shadow-lg shadow-orange-500/15">
          <div className="mx-auto max-w-4xl">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/30 transition mb-5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Canteen</span>
            </Link>
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-white/90">
              <HelpCircle className="h-4 w-4" />
              <span>Help & Billing Center</span>
            </div>
            <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight">
              Payment & Ordering FAQs
            </h1>
            <p className="mt-2 text-sm text-white/90 max-w-2xl">
              Quick answers on Razorpay checkout, live stock reservations, QR pickup passes, and our No-Refund policy.
            </p>
          </div>
        </div>

        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 -mt-5 space-y-6">
          <div className="rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-5 sm:p-6 flex items-start gap-3.5 shadow-sm">
            <ShieldAlert className="h-6 w-6 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-extrabold text-rose-950 dark:text-rose-200 uppercase tracking-wider">
                Strict No-Refund & No-Cancellation Policy
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-rose-900/90 dark:text-rose-200/80 leading-relaxed">
                Please double-check your items before paying. Confirmed orders cannot be cancelled, altered, or refunded under any circumstances.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-xs">
              <CreditCard className="h-5 w-5 text-[#ff5e3a]" />
              <p className="mt-2 text-xs font-extrabold text-stone-900 dark:text-white">Razorpay & Pay Later</p>
              <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">UPI, cards, wallets, plus Faculty Pay Later.</p>
            </div>
            <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-xs">
              <Clock className="h-5 w-5 text-[#ff5e3a]" />
              <p className="mt-2 text-xs font-extrabold text-stone-900 dark:text-white">5-Minute Cart Lock</p>
              <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">Stock holds live for 5 minutes during checkout.</p>
            </div>
            <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-4 shadow-xs">
              <QrCode className="h-5 w-5 text-[#ff5e3a]" />
              <p className="mt-2 text-xs font-extrabold text-stone-900 dark:text-white">Counter #1 QR Scan</p>
              <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">Instant collection scan moves Order Placed to Collected.</p>
            </div>
          </div>

          <div className="space-y-3">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 sm:p-6 shadow-xs"
              >
                <h3 className="text-sm sm:text-base font-extrabold text-stone-900 dark:text-white">
                  {item.q}
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {item.a}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-stone-100/80 dark:bg-white/[0.04] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-stone-900 dark:text-white">
                Still Need Help With an Order?
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-400">
                Contact us via the Support Desk or inspect your active order tokens.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              <Link
                href="/support"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
              >
                <span>Support Desk</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/terms"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-white/15 bg-white dark:bg-[#161822] px-4 py-2 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-white/10 transition"
              >
                <span>Terms & Policy</span>
              </Link>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
