/// <reference lib="webworker" />

import { defaultCache } from '@serwist/turbopack/worker';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { CacheFirst, NetworkFirst, NetworkOnly, Serwist } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const CACHED_POS_ROUTES = new Set([
  '/billing',
  '/print',
  '/products',
  '/dashboard',
  '/settings',
]);

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // 1. Never cache API mutations or auth endpoints
    {
      matcher: ({ url }) => url.pathname.startsWith('/api/'),
      handler: new NetworkOnly(),
    },

    // 2. Core POS pages: NetworkFirst with 3s timeout for flaky shop networks
    {
      matcher: ({ request, url }) =>
        request.mode === 'navigate' && CACHED_POS_ROUTES.has(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'stockman-pos-pages-v1',
        networkTimeoutSeconds: 3,
        plugins: [
          {
            cacheWillUpdate: async ({ response }) =>
              response && response.status === 200 && !response.redirected ? response : null,
          },
        ],
      }),
    },

    // 3. Next.js RSC / App Router client navigations for POS pages
    {
      matcher: ({ request, url }) =>
        request.headers.get('RSC') === '1' && CACHED_POS_ROUTES.has(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'stockman-pos-rsc-v1',
        networkTimeoutSeconds: 3,
      }),
    },

    // 4. Static assets (JS, CSS, fonts, icons)
    {
      matcher: ({ request }) =>
        request.destination === 'style' ||
        request.destination === 'script' ||
        request.destination === 'font',
      handler: new CacheFirst({
        cacheName: 'stockman-static-v1',
      }),
    },

    // 5. Serwist defaults for everything else
    ...defaultCache,
  ],
  fallbacks: {
    entries: [
      {
        url: '/offline',
        matcher: ({ request }) => request.destination === 'document',
      },
    ],
  },
});

serwist.addEventListeners();