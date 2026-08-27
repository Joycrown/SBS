import type { MetadataRoute } from 'next';
import { APP_NAME, CHURCH_NAME, CHURCH_SHORT_NAME, SCHOOL_NAME } from '@/lib/config/church';

export const dynamic = 'force-static';

export function GET(): Response {
  const manifest: MetadataRoute.Manifest = {
    name: `${APP_NAME} — ${CHURCH_SHORT_NAME}`,
    short_name: 'SBS',
    description: `${SCHOOL_NAME} records for ${CHURCH_NAME}`,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#F8FAFC',
    theme_color: '#240C6C',
    categories: ['education'],
    icons: [
      { src: '/images/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/images/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // Android crops a maskable icon to whatever shape the launcher uses, so it must be one that
      // survives a circle. The logo is round already, which is why the same file serves both.
      { src: '/images/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };

  return Response.json(manifest, {
    headers: { 'Content-Type': 'application/manifest+json' },
  });
}
