'use client'

import { appBrazuerao } from '@/repositories/apiBrazuerao'
import { useEffect, useState } from 'react'

interface SiteAdminState {
  isSiteAdmin: boolean
  isLoading: boolean
}

/** In-memory cache per user: avoids flicker when coming back to a page. */
let cache: { userId: string; isSiteAdmin: boolean } | null = null

async function fetchIsSiteAdmin(): Promise<boolean> {
  try {
    const { data } = await appBrazuerao.get('/user/site-admin')
    // The client may not throw on 4xx/5xx: only an explicit true counts.
    return data?.isSiteAdmin === true
  } catch {
    return false
  }
}

/**
 * Whether the current user is a site admin. UI only: never use it to
 * protect anything, the server checks again on every admin request.
 */
export function useIsSiteAdmin(userId?: string | null): SiteAdminState {
  const cached = userId && cache?.userId === userId ? cache : null

  const [state, setState] = useState<SiteAdminState>({
    isSiteAdmin: cached?.isSiteAdmin ?? false,
    isLoading: !!userId && !cached,
  })

  useEffect(() => {
    if (!userId) {
      setState({ isSiteAdmin: false, isLoading: false })
      return
    }
    if (cache?.userId === userId) {
      setState({ isSiteAdmin: cache.isSiteAdmin, isLoading: false })
      return
    }

    let cancelled = false
    setState((prev) => ({ ...prev, isLoading: true }))

    fetchIsSiteAdmin().then((isSiteAdmin) => {
      cache = { userId, isSiteAdmin }
      if (!cancelled) setState({ isSiteAdmin, isLoading: false })
    })

    return () => {
      cancelled = true
    }
  }, [userId])

  return state
}

/** Call on logout so another account on the same tab starts clean. */
export const clearSiteAdminCache = () => {
  cache = null
}
