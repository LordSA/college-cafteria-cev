import type { Metadata } from 'next';
import { createPublicPageMetadata } from '../../lib/siteConfig';

export const metadata: Metadata = createPublicPageMetadata({
  title: 'Support & Feedback',
  description:
    'Submit feedback, inquiries, or support tickets to the Cafeteria CEV campus dining team at College of Engineering Vadakara.',
  path: '/support/',
});

export default function SupportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
