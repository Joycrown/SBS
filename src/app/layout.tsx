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

/**
 * The Supabase origin, for the preconnect below. Referenced literally so Next inlines it, and
 * parsed rather than interpolated so a malformed value yields no tag instead of a broken one.
 */
const SUPABASE_ORIGIN: string | null = (() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (url === undefined || url === '') return null;

  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
})();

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
      <head>
        {/*
         * Opens the connection to Supabase while the page is still parsing.
         *
         * Every screen's first query is to this origin, and it cannot start until DNS, the TCP
         * handshake and the TLS negotiation have all completed — which on mobile data is a few
         * hundred milliseconds before a single byte of the query is sent. Doing it here overlaps
         * that setup with parsing and hydration instead of paying it after them.
         */}
        {SUPABASE_ORIGIN === null ? null : (
          <>
            <link rel="preconnect" href={SUPABASE_ORIGIN} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={SUPABASE_ORIGIN} />
          </>
        )}
      </head>
      <body>{children}</body>
    </html>
  );
}
