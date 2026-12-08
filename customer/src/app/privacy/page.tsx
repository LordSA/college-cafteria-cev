'use client';

import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';

export default function PrivacyPolicyPage() {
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
              Privacy Policy
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
              Last Updated: December 2026 &middot; Cafeteria CEV, College of Engineering Vadakara
            </p>
          </div>

          <article className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-8 shadow-xs space-y-7 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                1. Information We Collect
              </h2>
              <p>
                Cafeteria CEV collects only the details needed to provide digital canteen ordering for registered students, faculty members, and campus staff:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Account Information:</strong> Name, campus email address, authentication method (Email or Google Sign-In), user role (Student, Faculty, or Staff), optional phone number, and selected preset profile avatar.
                </li>
                <li>
                  <strong>Order &amp; Cart Data:</strong> Selected dishes, quantities, temporary 5-minute cart reservation session IDs, order totals, payment verification references, pickup tokens, and collection timestamps.
                </li>
                <li>
                  <strong>Support Requests:</strong> Messages and issue details submitted through the in-app Support Desk.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                2. How Your Information Is Used
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>To reserve live inventory during checkout and process confirmed food orders.</li>
                <li>To issue and verify single-use digital QR collection passes at the canteen pickup counter.</li>
                <li>To maintain Faculty Pay Later balances and periodic dues settlement records.</li>
                <li>To investigate uncaptured or disputed transactions and respond to Support Desk tickets.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                3. Payment Data &amp; Security
              </h2>
              <p>
                Online payments are processed through Razorpay over encrypted PCI-DSS compliant infrastructure. Cafeteria CEV does not view or store your bank account passwords, card numbers, CVV codes, or UPI PINs—only transaction IDs and verification status returned by the gateway.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                4. Data Sharing &amp; Storage
              </h2>
              <p>
                We do not sell or rent user data to third parties. Information is shared strictly with core service providers required to operate the platform (Supabase for authentication and database storage, and Razorpay for payment processing) and with authorized Cafeteria CEV staff for order fulfillment and accounting.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                5. Data Retention &amp; Contact
              </h2>
              <p>
                Order logs and accounting records are retained for campus audit and support resolution purposes. For privacy questions, account updates, or data removal requests, contact us via the{' '}
                <Link href="/support" className="font-semibold text-[#ff5e3a] hover:underline">
                  Support Desk
                </Link>{' '}
                or email{' '}
                <a href="mailto:cafeteriacev@gmail.com" className="font-semibold text-[#ff5e3a] hover:underline">
                  cafeteriacev@gmail.com
                </a>
                .
              </p>
            </section>
          </article>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-600 dark:text-stone-400">
            <Link href="/terms" className="hover:text-[#ff5e3a] transition">
              Terms &amp; Conditions
            </Link>
            <span>&middot;</span>
            <Link href="/payment-faq" className="hover:text-[#ff5e3a] transition">
              Payment FAQs
            </Link>
            <span>&middot;</span>
            <Link href="/support" className="hover:text-[#ff5e3a] transition">
              Support Desk
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
