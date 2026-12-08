'use client';

import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { AlertTriangle, FileText, QrCode, Clock, Wallet, ArrowLeft, HelpCircle } from 'lucide-react';

export default function TermsPage() {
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
              <FileText className="h-4 w-4" />
              <span>Terms & Conditions</span>
            </div>
            <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight">
              Terms of Use & No-Refund Policy
            </h1>
            <p className="mt-2 text-sm text-white/90 max-w-2xl">
              Rules governing digital food reservations, payments, and QR pickup at Cafeteria CEV. Effective: December 2026.
            </p>
          </div>
        </div>

        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 -mt-5 space-y-4">
          <section className="rounded-3xl border-2 border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-6 sm:p-7 shadow-sm">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex-shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base sm:text-lg font-extrabold text-rose-950 dark:text-rose-200">
                  Strict No-Refund & No-Cancellation Policy
                </h2>
                <p className="text-sm text-rose-900/90 dark:text-rose-200/80 leading-relaxed">
                  All orders placed on Cafeteria CEV are <strong>final</strong>. Once online payment is verified or a Faculty Pay Later order is confirmed, stock is permanently deducted and no cancellations, modifications, or refunds will be issued for change of mind or uncollected tokens.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 dark:bg-orange-500/10 text-[#ff5e3a]">
                <Clock className="h-4 w-4" />
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-white">
                1. Cart Reservation & Live Inventory
              </h2>
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              Adding tracked menu items to your cart reserves stock for <strong>5 minutes</strong>. If checkout is not completed before the countdown expires, locked items are automatically released back to live canteen inventory for other campus buyers.
            </p>
          </section>

          <section className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 dark:bg-orange-500/10 text-[#ff5e3a]">
                <QrCode className="h-4 w-4" />
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-white">
                2. Order Pickup & QR Pass Validity
              </h2>
            </div>
            <ul className="space-y-2.5 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ff5e3a] flex-shrink-0" />
                <span>
                  Orders progress from <strong className="text-stone-900 dark:text-stone-100">Order Placed</strong> to <strong className="text-stone-900 dark:text-stone-100">Collected</strong> upon scanning at Counter #1.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ff5e3a] flex-shrink-0" />
                <span>
                  Each QR Collection Pass is single-use and subject to configured canteen expiration windows. Expired or already-scanned passes cannot be redeemed.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ff5e3a] flex-shrink-0" />
                <span>
                  Please verify your packed items at Counter #1 before leaving. Keep your digital QR pass confidential until scanned by canteen staff.
                </span>
              </li>
            </ul>
          </section>

          <section className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 dark:bg-orange-500/10 text-[#ff5e3a]">
                <Wallet className="h-4 w-4" />
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-white">
                3. Pricing & Payment Modes
              </h2>
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              All menu prices are listed in Indian Rupees (₹). Online orders are paid immediately via Razorpay (UPI, cards, netbanking, and wallets). Eligible faculty accounts may place orders under Faculty Pay Later and remain responsible for settling accrued dues as scheduled by canteen management.
            </p>
          </section>

          <section className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-stone-100/80 dark:bg-white/[0.04] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-stone-900 dark:text-white">
                Questions About Payments or Orders?
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-400">
                Review our Payment FAQs or reach out through the Support & Feedback Desk.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              <Link
                href="/payment-faq"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>Payment FAQs</span>
              </Link>
              <Link
                href="/privacy"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-white/15 bg-white dark:bg-[#161822] px-4 py-2 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-white/10 transition"
              >
                <span>Privacy Policy</span>
              </Link>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
