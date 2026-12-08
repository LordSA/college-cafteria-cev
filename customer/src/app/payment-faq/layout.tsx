import type { Metadata } from 'next';
import { createPublicPageMetadata } from '../../lib/siteConfig';

export const metadata: Metadata = createPublicPageMetadata({
  title: 'Payment FAQs',
  description:
    'Answers on Razorpay online payments, Faculty Pay Later, same-day QR pickup passes, and failed or completed order refund rules.',
  path: '/payment-faq/',
});

export default function PaymentFaqLayout({ children }: { children: React.ReactNode }) {
  return children;
}
