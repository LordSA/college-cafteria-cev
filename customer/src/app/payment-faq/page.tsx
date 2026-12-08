'use client';

import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';

const FAQS = [
  {
    q: 'What payment methods are accepted?',
    a: 'You can pay online via Razorpay using UPI, debit/credit cards, netbanking, or wallets. Registered Faculty accounts also have access to the Faculty Pay Later option.',
  },
  {
    q: 'Can I cancel a completed order or request a refund?',
    a: 'No. Completed and confirmed orders cannot be cancelled or refunded once payment is verified or a Faculty Pay Later order is placed.',
  },
  {
    q: 'What happens if money was debited, but my order was not confirmed?',
    a: 'Uncaptured or failed Razorpay payments where an order was not created are automatically reversed by Razorpay and your bank within 5 to 7 business days. If you still need help, submit a ticket on the Support Desk or email cafeteriacev@gmail.com with your payment ID.',
  },
  {
    q: 'Why does my cart have a 5-minute countdown?',
    a: 'Tracked items added to your cart are reserved for 5 minutes while you complete checkout so other users do not purchase the same remaining stock. When the timer expires, reserved items return to live stock automatically.',
  },
  {
    q: 'How do I collect my order and when does it expire?',
    a: 'Present your digital QR pickup pass from your active order at the canteen counter to mark it as Collected. Orders must be collected on the same day they are placed; uncollected orders expire at the end of that day.',
  },
  {
    q: 'How does Faculty Pay Later work?',
    a: 'Verified Faculty accounts can choose Pay Later at checkout and settle their accumulated balance periodically from their Profile or with canteen management.',
  },
];

export default function PaymentFaqPage() {
  return (
    <>
      <Header />
      <main className="min-h-screen bg-[#fafaf9] dark:bg-[#0d0e12] py-8 sm:py-12 px-4 sm:px-6 lg:px-8 pb-32 md:pb-16 transition-colors duration-200">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="space-y-2 border-b border-stone-200 dark:border-white/10 pb-6">
            <Link
              href="/"
              className="inline-block text-xs font-semibold text-[#ff5e3a] hover:underline"
            >
              Back to Cafeteria CEV
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-white">
              Payment FAQs
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
              Answers on Razorpay payments, Faculty Pay Later, cart locks, and same-day pickup rules.
            </p>
          </div>

          <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] divide-y divide-stone-200/80 dark:divide-white/10 shadow-xs">
            {FAQS.map((item) => (
              <section key={item.q} className="p-6 sm:p-7 space-y-2">
                <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                  {item.q}
                </h2>
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {item.a}
                </p>
              </section>
            ))}
          </div>

          <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-stone-900 dark:text-white">
                Need help with an order or payment?
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Contact{' '}
                <a href="mailto:cafeteriacev@gmail.com" className="font-semibold text-[#ff5e3a] hover:underline">
                  cafeteriacev@gmail.com
                </a>{' '}
                or open a ticket in Support.
              </p>
            </div>
            <Link
              href="/support"
              className="inline-flex items-center justify-center rounded-xl bg-[#ff5e3a] px-4 py-2 text-xs font-bold text-white hover:opacity-95 transition flex-shrink-0"
            >
              Open Support Desk
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-600 dark:text-stone-400">
            <Link href="/terms" className="hover:text-[#ff5e3a] transition">
              Terms &amp; Conditions
            </Link>
            <span>&middot;</span>
            <Link href="/privacy" className="hover:text-[#ff5e3a] transition">
              Privacy Policy
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
