'use client';

import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';

export default function TermsPage() {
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
              Terms &amp; Conditions
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
              Effective Date: December 2026 &middot; Cafeteria CEV, College of Engineering Vadakara
            </p>
          </div>

          <article className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-8 shadow-xs space-y-7 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                1. Acceptance &amp; Eligibility
              </h2>
              <p>
                By accessing or placing an order through Cafeteria CEV, you agree to these Terms &amp; Conditions. Ordering services are provided for registered students, faculty members, and campus staff of College of Engineering Vadakara.
              </p>
              <p>
                You are responsible for maintaining the confidentiality of your login session and your digital pickup QR passes, and for verifying order details prior to payment.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                2. Operating Hours &amp; Menu Availability
              </h2>
              <p>
                Standard ordering and service hours are Monday through Friday, 9:00 AM to 4:00 PM (with an afternoon break from 2:00 PM to 2:30 PM). Saturday operations (9:00 AM to 4:00 PM) apply only on designated special or working campus Saturdays.
              </p>
              <p>
                Canteen availability, item pricing, and stock counts update in real time and may change without prior notice based on kitchen supply or campus schedules.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                3. Cart Reservations
              </h2>
              <p>
                Tracked menu items added to your cart are temporarily reserved for 5 minutes to protect stock during checkout. If checkout is not completed within that window, the reservation expires and items are released back to live inventory.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                4. Payments, Closed-Loop Digital Wallet &amp; Faculty Pay Later
              </h2>
              <p>
                All prices are stated in Indian Rupees (₹). Online payments are processed via Razorpay (UPI, debit/credit cards, netbanking, and supported wallets).
              </p>
              <p>
                <strong>Cafeteria CEV Closed-Loop Wallet:</strong> Wallet balances represent prepaid meal credits issued solely for purchasing food and beverages at Cafeteria CEV. Wallet credits are strictly <strong>non-withdrawable, non-encashable, and non-transferable to bank accounts or UPI IDs</strong>. Students may load wallet credits at the canteen counter (offline cash via Store QR) or through Friend QR recharges funded via Razorpay (minimum online recharge ₹10; standard Razorpay domestic gateway fees of approximately 2% plus GST apply per Razorpay merchant terms). Wallet food purchases inside Cafeteria CEV incur zero gateway fees.
              </p>
              <p>
                Eligible faculty accounts have access to the Faculty Pay Later option. Faculty members using Pay Later agree to settle accrued balances periodically with Cafeteria CEV.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                5. Cancellations &amp; Refunds
              </h2>
              <p>
                Customer-initiated cancellations of confirmed orders are not permitted once preparation begins. If an administrator cancels a paid order before collection due to item unavailability or operational issues, the full order value is refunded directly into your closed-loop Cafeteria CEV Wallet as non-withdrawable meal credit.
              </p>
              <p>
                If an online Razorpay payment is debited from your bank or UPI app without an order or wallet top-up being confirmed (an uncaptured or failed transaction), Razorpay and your issuing bank automatically reverse the uncaptured amount within standard banking timelines (typically 5 to 7 business days). If an issue persists, report it through our Support Desk with your payment reference.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                6. Same-Day Pickup &amp; Order Expiry
              </h2>
              <p>
                Confirmed orders progress from <strong>Order Placed</strong> to <strong>Collected</strong> when your digital QR pass is scanned at the canteen pickup counter. Please check packed items at collection time.
              </p>
              <p>
                Every order must be collected on the same calendar day it is placed. Any order left uncollected at the end of the ordering day expires automatically and is forfeited without refund.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                7. Misuse &amp; Service Updates
              </h2>
              <p>
                Users must not duplicate, forge, or share active pickup QR codes, or interfere with ordering workflows and inventory locks. Cafeteria CEV may suspend accounts involved in misuse and may revise these Terms &amp; Conditions at any time by updating this page.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                8. Support &amp; Contact
              </h2>
              <p>
                For order issues, payment discrepancies, or questions about these terms, submit a ticket via the{' '}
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
            <Link href="/privacy" className="hover:text-[#ff5e3a] transition">
              Privacy Policy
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
