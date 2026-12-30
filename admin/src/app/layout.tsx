import type { Metadata } from 'next';
import { DM_Sans, Bricolage_Grotesque, JetBrains_Mono } from 'next/font/google';
import { AdminAuthProvider } from '../context/AdminAuthContext';
import { AdminAppShell } from '../components/AdminAppShell';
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
  title: 'Cafeteria CEV Admin — Canteen Management Interface',
  description: 'Operations, kitchen display, inventory, and order management dashboard.',
  applicationName: 'Cafeteria CEV Admin',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
  icons: {
    icon: [
      { url: '/logo/logo_clr.svg', type: 'image/svg+xml' },
      { url: '/icons/cafe%20ico%201.png', type: 'image/png' },
    ],
    shortcut: '/icons/cafe%20ico%201.png',
    apple: '/icons/cafe%20ico%201.png',
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Cafeteria CEV Admin',
    statusBarStyle: 'default',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${dmSans.variable} ${bricolageDisplay.variable} ${jetbrainsMono.variable}`}>
      <body className="flex min-h-screen flex-col antialiased selection:bg-[#FF5200] selection:text-white bg-[#fafaf9] text-[#1c1917] font-sans">
        <AdminAuthProvider>
          <AdminAppShell>{children}</AdminAppShell>
        </AdminAuthProvider>
      </body>
    </html>
  );
}
