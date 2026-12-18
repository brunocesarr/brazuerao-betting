import type { MetadataRoute } from 'next'

/**
 * Installable app ("Add to Home Screen"). Opens straight on the betting page;
 * signed-out users are sent to login and back by the proxy. No service worker
 * on purpose: nothing is cached offline, so stale bets/rankings can't appear.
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
      { name: 'Minha aposta', url: '/betting' },
      { name: 'Ranking', url: '/leaderboard' },
    ],
  }
}
