import type { Metadata } from 'next';
import { createPublicPageMetadata } from '../../lib/siteConfig';

export const metadata: Metadata = createPublicPageMetadata({
  title: 'Download Cafeteria CEV App',
  description:
    'Install the Cafeteria CEV Android APK or add the iOS web app to your Home Screen for fast campus meal pre-orders at College of Engineering Vadakara.',
  path: '/download/',
});

export default function DownloadLayout({ children }: { children: React.ReactNode }) {
  return children;
}
