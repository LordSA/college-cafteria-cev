import type { Metadata } from 'next';
import { createPublicPageMetadata } from '../../lib/siteConfig';

export const metadata: Metadata = createPublicPageMetadata({
  title: 'Terms & Conditions',
  description:
    'Read Cafeteria CEV service rules, Counter #1 takeaway pickup policies, operating hours, and strict no-refund & no-cancellation terms.',
  path: '/terms/',
});

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
