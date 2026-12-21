/* Brazuerão service worker.
 *
 * Rules (keep bets and rankings always fresh):
 * - NEVER caches /api/* or pages.
 * - Pages always go to the network; only when the network fails, a branded
 *   offline page is shown instead of the browser error.
 * - Content-hashed build assets (/_next/static/*) are cache-first: they
 *   never change for a given URL, so this is always safe.
 */
const VERSION = 'v1'
const STATIC_CACHE = `brz-static-${VERSION}`
const OFFLINE_CACHE = `brz-offline-${VERSION}`
const OFFLINE_URL = '/offline.html'
const MAX_STATIC_ENTRIES = 150

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, OFFLINE_CACHE])
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith('brz-') && !keep.has(key))
          .map((key) => caches.delete(key))
      )
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable()
      }
      await self.clients.claim()
    })()
  )
})

async function trimCache(cache) {
  const keys = await cache.keys()
  const excess = keys.length - MAX_STATIC_ENTRIES
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i])
  }
}

async function cacheFirst(event) {
  const cache = await caches.open(STATIC_CACHE)
  const cached = await cache.match(event.request)
  if (cached) return cached

  const response = await fetch(event.request)
  if (response.ok && response.type === 'basic') {
    event.waitUntil(
      cache
        .put(event.request, response.clone())
        .then(() => trimCache(cache))
        .catch(() => {})
    )
  }
  return response
}

async function networkWithOfflineFallback(event) {
  try {
    const preloaded = await event.preloadResponse
    if (preloaded) return preloaded
    return await fetch(event.request)
  } catch {
    const cache = await caches.open(OFFLINE_CACHE)
    return (await cache.match(OFFLINE_URL)) || Response.error()
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(networkWithOfflineFallback(event))
    return
  }

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(event))
  }
  // Everything else: default browser behaviour (network).
})
