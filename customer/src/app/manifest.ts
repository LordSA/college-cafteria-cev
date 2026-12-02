import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Cafeteria CEV',
    short_name: 'Cafeteria CEV',
    description:
      'Digital ordering, pre-orders, and queue-free meals for college students and faculty at College of Engineering Vadakara.',
    start_url: '/',
    display: 'standalone',
    background_color: '#fafaf9',
    theme_color: '#ff5e3a',
    icons: [
      {
        src: '/icons/cafe%20ico%201.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/logo/logo_clr.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
