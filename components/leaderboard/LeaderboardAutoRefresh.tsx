'use client'

import { useRefreshLeaderboard } from '@/lib/contexts/LeaderboardContext'
import { useEffect, useRef } from 'react'

/** Only refetch after the tab/app was in the background for a while. */
const MIN_HIDDEN_MS = 30_000

/**
 * On phones people switch apps all the time and come back to a stale
 * ranking. Refreshes when the page becomes visible again (after 30s+ in
 * the background) and when the connection comes back.
 */
export default function LeaderboardAutoRefresh() {
  const refresh = useRefreshLeaderboard()
  const refreshRef = useRef(refresh)

  useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])

  useEffect(() => {
    let hiddenAt: number | null =
      document.visibilityState === 'hidden' ? Date.now() : null

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        return
      }
      if (
        hiddenAt !== null &&
        Date.now() - hiddenAt >= MIN_HIDDEN_MS &&
        navigator.onLine
      ) {
        refreshRef.current()
      }
      hiddenAt = null
    }

    const onOnline = () => refreshRef.current()

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  return null
}
