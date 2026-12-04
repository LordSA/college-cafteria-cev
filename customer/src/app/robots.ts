import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/siteConfig';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/$',
          '/download',
          '/privacy',
          '/terms',
          '/payment-faq',
          '/support',
          '/_next/static/',
          '/banner.png',
          '/manifest.webmanifest',
          '/sitemap.xml',
          '/logo/',
          '/icons/',
          '/lg_title_blk.svg',
          '/lg_t_w.svg',
          '/logo%20title.svg',
        ],
        disallow: ['/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
