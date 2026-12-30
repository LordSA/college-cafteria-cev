import type { Metadata } from 'next';
import { DM_Sans, Bricolage_Grotesque, JetBrains_Mono } from 'next/font/google';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { NotificationProvider } from '../context/NotificationContext';
import { ThemeProvider } from '../context/ThemeContext';
import { StoreStatusProvider } from '../context/StoreStatusContext';
import { StoreStatusGuard } from '../components/StoreStatusGuard';
import { MobileBottomNav } from '../components/MobileBottomNav';
import { AppUpdatePrompt } from '../components/AppUpdatePrompt';
import { OtaUpdateBridge } from '../components/OtaUpdateBridge';
import { TauriLinkHandler } from '../components/TauriLinkHandler';
import {
  DEFAULT_DESCRIPTION,
  GOOGLE_SITE_VERIFICATION,
  SITE_URL,
} from '../lib/siteConfig';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const bricolageDisplay = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Cafeteria CEV',
    template: '%s | Cafeteria CEV',
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: 'Cafeteria CEV',
  keywords: [
    'Cafeteria CEV',
    'College of Engineering Vadakara canteen',
    'CEV canteen',
    'campus food ordering',
    'digital cafeteria',
    'Vadakara',
  ],
  authors: [{ name: 'Shibili Aman TK' }],
  creator: 'Shibili Aman TK',
  publisher: 'Cafeteria CEV',
  alternates: {
    canonical: '/',
  },
  verification: {
    google: GOOGLE_SITE_VERIFICATION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  icons: {
    icon: [
      { url: '/logo/logo_clr.svg', type: 'image/svg+xml' },
      { url: '/icons/cafe%20ico%201.png', type: 'image/png' },
    ],
    apple: '/icons/cafe%20ico%201.png',
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Cafeteria CEV',
    statusBarStyle: 'default',
  },
  openGraph: {
    title: 'Cafeteria CEV',
    description: DEFAULT_DESCRIPTION,
    url: `${SITE_URL}/`,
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
    title: 'Cafeteria CEV — College Canteen Pre-Order & Digital Dining',
    description: DEFAULT_DESCRIPTION,
    images: ['/banner.png'],
  },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      name: 'Cafeteria CEV',
      url: `${SITE_URL}/`,
      description: DEFAULT_DESCRIPTION,
    },
    {
      '@type': 'CafeOrCoffeeShop',
      name: 'Cafeteria CEV',
      url: `${SITE_URL}/`,
      image: `${SITE_URL}/banner.png`,
      servesCuisine: 'South Indian, Campus Dining, Beverages, Snacks',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'College of Engineering Vadakara, Mandarathur',
        addressLocality: 'Vadakara',
        addressRegion: 'KL',
        addressCountry: 'IN',
      },
      openingHoursSpecification: [
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
          opens: '09:00',
          closes: '16:00',
        },
      ],
    },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${dmSans.variable} ${bricolageDisplay.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex min-h-screen flex-col antialiased bg-[#fafaf9] dark:bg-[#0d0e12] text-stone-900 dark:text-stone-100 transition-colors duration-200">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <ThemeProvider>
          <StoreStatusProvider>
            <AuthProvider>
              <CartProvider>
                <NotificationProvider>
                  <StoreStatusGuard>
                    {children}
                  </StoreStatusGuard>
                  <AppUpdatePrompt />
                  <OtaUpdateBridge />
                  <TauriLinkHandler />
                  <MobileBottomNav />
                </NotificationProvider>
              </CartProvider>
            </AuthProvider>
          </StoreStatusProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
