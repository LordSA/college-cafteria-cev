import type { Metadata } from 'next';
import { createPublicPageMetadata } from '../../lib/siteConfig';

export const metadata: Metadata = createPublicPageMetadata({
  title: 'Account & Data Deletion',
  description:
    'Request deletion of your Cafeteria CEV account and personal profile data, or review what records are deleted and retained.',
  path: '/delete-account/',
});

export default function DeleteAccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
