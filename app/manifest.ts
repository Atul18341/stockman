import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Stockman ',
    short_name: 'Stockman',
    description: 'Offline-first GST Billing & Inventory Software',
    start_url: '/login',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#0f172a',
    orientation: 'any',
    icons: [
      {
        src: '/icons/icon-192x192.webp',
        sizes: '192x192',
        type: 'image/webp',
      },
      {
        src: '/icons/icon-512x512.webp',
        sizes: '512x512',
        type: 'image/webp',
        purpose: 'maskable',
      },
    ],
  };
}