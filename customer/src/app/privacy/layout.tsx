import type { Metadata } from 'next';
import { createPublicPageMetadata } from '../../lib/siteConfig';

export const metadata: Metadata = createPublicPageMetadata({
  title: 'Privacy Policy',
  description:
    'Learn how Cafeteria CEV collects, protects, and uses campus customer profile, payment, and order data at College of Engineering Vadakara.',
  path: '/privacy/',
});

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
