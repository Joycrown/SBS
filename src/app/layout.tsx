import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { APP_NAME, CHURCH_NAME, CHURCH_SHORT_NAME, SCHOOL_NAME } from '@/lib/config/church';

const inter = Inter({
  variable: '--font-sans',
  subsets: ['latin'],
  display: 'swap',
});

const DESCRIPTION = `${SCHOOL_NAME} records for ${CHURCH_NAME}: enrolment, weekly registers, visitors, workforce attendance and the Thursday online preparatory class.`;

export const metadata: Metadata = {
  // metadataBase resolves the relative image paths below into the absolute URLs that Open Graph
  // requires. Without it Next warns and social previews fall back to no image at all.
  ...(process.env.APP_URL === undefined ? {} : { metadataBase: new URL(process.env.APP_URL) }),
  title: {
    default: `${APP_NAME} — ${CHURCH_SHORT_NAME}`,
    // Pages set their own title; this frames it so a tab never reads just "Students".
    template: `%s · ${APP_NAME}`,
  },
  description: DESCRIPTION,
  applicationName: APP_NAME,
  manifest: '/manifest.webmanifest',
  // No `icons` key: icon.png and apple-icon.png in this folder are picked up by convention, and
  // naming them here as well would emit each link twice.
  openGraph: {
    type: 'website',
    siteName: APP_NAME,
    title: `${APP_NAME} — ${CHURCH_SHORT_NAME}`,
    description: DESCRIPTION,
    locale: 'en_NG',
    images: [{ url: '/images/og-image.jpg', width: 1200, height: 630, alt: CHURCH_NAME }],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${APP_NAME} — ${CHURCH_SHORT_NAME}`,
    description: DESCRIPTION,
    images: ['/images/og-image.jpg'],
  },
  // A private records system: nothing here belongs in a search index.
  robots: { index: false, follow: false, nocache: true },
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: 'default' },
  formatDetection: { telephone: false },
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
