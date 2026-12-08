'use client';

import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { ShieldCheck, Lock, Database, ArrowLeft, HelpCircle, FileText } from 'lucide-react';

const SECTIONS = [
  {
    icon: ShieldCheck,
    title: '1. Information We Collect',
    items: [
      {
        label: 'Account Details:',
        text: 'Name, campus email address, authentication identifier (Email or Google Sign-In), user role (Student, Faculty, or Guest), optional phone number, and selected preset avatar.',
      },
      {
        label: 'Order & Cart Records:',
        text: 'Items ordered, quantities, live 5-minute cart lock session identifiers, payment status, digital collection tokens, and QR scan timestamps.',
      },
      {
        label: 'Support Submissions:',
        text: 'Feedback or payment issue reports submitted through the Support & Feedback Desk.',
      },
    ],
  },
  {
    icon: Lock,
    title: '2. Payment Security',
    body: 'All online UPI, card, wallet, and netbanking payments are handled exclusively by Razorpay over encrypted PCI-DSS compliant channels. Cafeteria CEV never sees or stores your card numbers, CVV codes, or UPI PINs—only payment verification references and order totals.',
  },
  {
    icon: Database,
    title: '3. How Your Data Is Used',
    items: [
      {
        label: 'Order Fulfillment:',
        text: 'Reserving stock during the 5-minute checkout window, generating your Counter #1 QR collection pass, and verifying handover.',
      },
      {
        label: 'Faculty Pay Later Ledger:',
        text: 'Tracking unpaid and settled monthly dues for verified faculty accounts.',
      },
      {
        label: 'Account Integrity & Support:',
        text: 'Resolving payment verification discrepancies and preventing unauthorized order claims.',
      },
    ],
  },
];

export default function PrivacyPolicyPage() {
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
              <ShieldCheck className="h-4 w-4" />
              <span>Privacy & Data Protection</span>
            </div>
            <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight">
              Privacy Policy
            </h1>
            <p className="mt-2 text-sm text-white/90 max-w-2xl">
              How Cafeteria CEV handles your account, payment verification, and order data. Last updated: December 2026.
            </p>
          </div>
        </div>

        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 -mt-5 space-y-4">
          {SECTIONS.map((section) => {
            const Icon = section.icon;
            return (
              <section
                key={section.title}
                className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-sm space-y-3"
              >
                <div className="flex items-center gap-2.5 text-stone-900 dark:text-white">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 dark:bg-orange-500/10 text-[#ff5e3a]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h2 className="text-base sm:text-lg font-extrabold tracking-tight">{section.title}</h2>
                </div>

                {section.body && (
                  <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                    {section.body}
                  </p>
                )}

                {section.items && (
                  <ul className="space-y-2.5 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                    {section.items.map((item) => (
                      <li key={item.label} className="flex items-start gap-2.5">
                        <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ff5e3a] flex-shrink-0" />
                        <span>
                          <strong className="text-stone-900 dark:text-stone-100">{item.label}</strong>{' '}
                          {item.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}

          <section className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-sm space-y-2.5">
            <h2 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-white">
              4. Data Sharing & Retention
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              We never sell or rent personal information to third parties. Data is shared only with authorized infrastructure providers (Supabase for authentication/storage and Razorpay for payment verification) and CEV Canteen staff for order fulfillment. Order logs are retained for campus accounting and dispute audits.
            </p>
          </section>

          <section className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-stone-100/80 dark:bg-white/[0.04] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-stone-900 dark:text-white">
                5. Privacy Inquiries & Support
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-400">
                For account deletion requests or data inquiries, submit a ticket via our Support Desk or speak with Canteen Counter #1 management.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              <Link
                href="/support"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>Support Desk</span>
              </Link>
              <Link
                href="/terms"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-white/15 bg-white dark:bg-[#161822] px-4 py-2 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-white/10 transition"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Terms & Policy</span>
              </Link>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
