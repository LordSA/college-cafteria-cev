'use client';

import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';

const MAILTO_HREF =
  'mailto:cafeteriacev@gmail.com?subject=Account%20Deletion%20Request%20%E2%80%93%20Cafeteria%20CEV';

export default function DeleteAccountPage() {
  return (
    <>
      <Header />
      <main className="min-h-screen bg-[#fafaf9] dark:bg-[#0d0e12] py-8 sm:py-12 px-4 sm:px-6 lg:px-8 pb-32 md:pb-16 transition-colors duration-200">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="space-y-2 border-b border-stone-200 dark:border-white/10 pb-6">
            <Link
              href="/"
              className="inline-block text-xs font-semibold text-[#FF5200] hover:underline"
            >
              Back to Cafeteria CEV
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-white">
              Account &amp; Data Deletion
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
              Cafeteria CEV &middot; College of Engineering Vadakara
            </p>
            <p className="pt-1 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              You can request permanent deletion of your Cafeteria CEV account and associated personal profile data at any time.
            </p>
          </div>

          <section className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-white">
              1. How to Request Deletion
            </h2>
            <ol className="list-decimal pl-5 space-y-2 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              <li>
                Send an email from the exact email address linked to your registered Google Sign-In or Cafeteria CEV account.
              </li>
              <li>
                Address the email to{' '}
                <a
                  href={MAILTO_HREF}
                  className="font-semibold text-[#FF5200] hover:underline break-all"
                >
                  cafeteriacev@gmail.com
                </a>{' '}
                with the subject line{' '}
                <span className="font-semibold text-stone-900 dark:text-white">
                  &ldquo;Account Deletion Request &ndash; Cafeteria CEV&rdquo;
                </span>
                .
              </li>
              <li>
                Include your display name so our team can verify account ownership and process the request.
              </li>
            </ol>

            <div className="pt-2">
              <a
                href={MAILTO_HREF}
                className="inline-flex items-center justify-center rounded-full bg-[#FF5200] hover:bg-[#E04800] px-6 py-3 text-xs font-bold text-white transition active:scale-95"
              >
                Email Support to Delete Account
              </a>
            </div>
          </section>

          <section className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-stone-900 dark:text-white">
              2. What Gets Deleted
            </h2>
            <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              Verified requests are processed within <strong>7 business days</strong>. Once completed, the following data is permanently removed or disassociated:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              <li>Your profile details (display name, email address, phone number, and selected avatar).</li>
              <li>Your Google OAuth User ID linkage and active authentication sessions.</li>
              <li>Access to place orders or sign in using the deleted account.</li>
            </ul>
          </section>

          <section className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-stone-900 dark:text-white">
              3. What Gets Retained &amp; Wallet Notice
            </h2>
            <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              <strong>Closed-Loop Wallet Balance:</strong> Prepaid Cafeteria CEV wallet credits are non-withdrawable and non-encashable. Please spend any remaining wallet balance at the canteen before submitting an account deletion request.
            </p>
            <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              <strong>Accounting &amp; Legal Records:</strong> Completed Razorpay payment references, order totals, and financial ledger entries may be retained strictly as required for campus canteen accounting, tax, audit, or legal compliance.
            </p>
          </section>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-600 dark:text-stone-400">
            <Link href="/" className="text-[#FF5200] hover:underline">
              Back to Homepage
            </Link>
            <span>&middot;</span>
            <Link href="/privacy" className="hover:text-[#FF5200] transition">
              Privacy Policy
            </Link>
            <span>&middot;</span>
            <Link href="/terms" className="hover:text-[#FF5200] transition">
              Terms &amp; Conditions
            </Link>
            <span>&middot;</span>
            <Link href="/support" className="hover:text-[#FF5200] transition">
              Support Desk
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
