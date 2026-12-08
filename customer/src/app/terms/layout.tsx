import type { Metadata } from 'next';
import { createPublicPageMetadata } from '../../lib/siteConfig';

export const metadata: Metadata = createPublicPageMetadata({
  title: 'Terms & Conditions',
  description:
    'Read Cafeteria CEV Terms & Conditions covering campus ordering, payments, same-day collection rules, and refund policies.',
  path: '/terms/',
});

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
