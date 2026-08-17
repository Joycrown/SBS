import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  variable: '--font-sans',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SBS — Sunday Bible School',
  description: 'Sunday Bible School records for Gospel Faith Mission International',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/images/GofamintLogo.png', apple: '/images/GofamintLogo.png' },
};

export const viewport: Viewport = {
  themeColor: '#240C6C',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
