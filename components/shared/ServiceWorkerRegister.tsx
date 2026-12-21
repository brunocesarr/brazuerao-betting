'use client'

import { useEffect } from 'react'

/**
 * Registers public/sw.js in production only (in dev it would fight hot
 * reload). Registration waits for "load" so it never competes with the
 * first paint on slow mobile networks.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch((error) =>
          console.error('Service worker registration failed:', error)
        )
    }

    if (document.readyState === 'complete') {
      register()
      return
    }
    window.addEventListener('load', register, { once: true })
    return () => window.removeEventListener('load', register)
  }, [])

  return null
}
