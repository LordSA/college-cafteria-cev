import type { Metadata } from 'next';

export const SITE_URL = (
  process.env.NEXT_PUBLIC_APP_URL || 'https://cafeteria.cev.ac.in'
).replace(/\/+$/, '');

export const GOOGLE_SITE_VERIFICATION = 'vHp0Wn1m1O5STQTq9x_jLS7MU7H6xP-o8w3xfRm-6y8';

export const DEFAULT_DESCRIPTION =
  'Order fresh hot meals ahead, skip the counter queue, and pick up effortlessly at Cafeteria CEV, College of Engineering Vadakara.';

export function createPublicPageMetadata(input: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  const normalizedPath = input.path === '/' ? '/' : `${input.path.replace(/\/+$/, '')}/`;
  const canonicalUrl = `${SITE_URL}${normalizedPath}`;

  return {
    title: input.title,
    description: input.description,
    alternates: {
      canonical: normalizedPath,
    },
    openGraph: {
      title: `${input.title} | Cafeteria CEV`,
      description: input.description,
      url: canonicalUrl,
      siteName: 'Cafeteria CEV',
      images: [
        {
          url: '/banner.png',
          width: 1200,
          height: 630,
          alt: 'Cafeteria CEV',
        },
      ],
      locale: 'en_IN',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${input.title} | Cafeteria CEV`,
      description: input.description,
      images: ['/banner.png'],
    },
  };
}
