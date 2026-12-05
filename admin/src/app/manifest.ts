import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Cafeteria CEV Admin',
    short_name: 'Canteen Admin',
    description: 'Operations, kitchen display, inventory, and order management dashboard.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: '#F47721',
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
