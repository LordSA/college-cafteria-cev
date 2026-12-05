import type { Metadata } from 'next';
import { AdminAuthProvider } from '../context/AdminAuthContext';
import './globals.css';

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
    <html lang="en">
      <body className="flex min-h-screen flex-col antialiased selection:bg-[#F47721] selection:text-white bg-[#FFFFFF] text-[#252525]">
        <AdminAuthProvider>{children}</AdminAuthProvider>
      </body>
    </html>
  );
}
