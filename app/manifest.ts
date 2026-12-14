import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Rookie.AI',
    short_name: 'Rookie',
    description:
      'Master JEE Main, JEE Advanced & NEET with Rookie.AI. Real-time 1v1 battles, 10,000+ PYQs, and Hinglish AI solutions.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#050914',
    theme_color: '#050914',
    categories: ['education', 'productivity'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
