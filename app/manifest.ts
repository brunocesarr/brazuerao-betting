import type { MetadataRoute } from 'next'

/**
 * Installable app ("Add to Home Screen"). Opens straight on the betting page;
 * signed-out users are sent to login and back by the proxy.
 *
 * The service worker (public/sw.js) never caches pages or /api: bets and
 * rankings are always fresh. It only keeps hashed static assets and shows a
 * branded offline page instead of the browser error.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Brazuerão Apostas',
    short_name: 'Brazuerão',
    description: 'Bolão da classificação final do Brasileirão Série A',
    id: '/',
    start_url: '/betting',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#082123',
    theme_color: '#082123',
    lang: 'pt-BR',
    dir: 'ltr',
    categories: ['sports', 'entertainment', 'games'],
    prefer_related_applications: false,
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png' },
      {
        src: '/pwa-icon/512?maskable=1',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Minha aposta',
        short_name: 'Apostar',
        url: '/betting',
        icons: [{ src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Ranking',
        url: '/leaderboard',
        icons: [{ src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Meus grupos',
        short_name: 'Grupos',
        url: '/user/groups',
        icons: [{ src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }],
      },
    ],
  }
}
