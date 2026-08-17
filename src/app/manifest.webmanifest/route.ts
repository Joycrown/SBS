import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export function GET(): Response {
  const manifest: MetadataRoute.Manifest = {
    name: 'SBS — Sunday Bible School',
    short_name: 'SBS',
    description: 'Sunday Bible School records for Gospel Faith Mission International',
    start_url: '/',
    display: 'standalone',
    background_color: '#F8FAFC',
    theme_color: '#240C6C',
    icons: [
      { src: '/images/GofamintLogo.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };

  return Response.json(manifest, {
    headers: { 'Content-Type': 'application/manifest+json' },
  });
}
