import type { Metadata } from 'next';
import { createPublicPageMetadata } from '../../lib/siteConfig';

export const metadata: Metadata = createPublicPageMetadata({
  title: 'Payment FAQs & No-Refund Policy',
  description:
    'Answers on Razorpay online payments, Counter #1 pickup, faculty pay later accounts, QR pickup passes, and Cafeteria CEV no-refund policy.',
  path: '/payment-faq/',
});

export default function PaymentFaqLayout({ children }: { children: React.ReactNode }) {
  return children;
}
