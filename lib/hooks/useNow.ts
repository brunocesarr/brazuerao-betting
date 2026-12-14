'use client'

import { useEffect, useState } from 'react'

/**
 * Current time (epoch ms), refreshed every `intervalMs`.
 *
 * The initial value differs between server and client, so only render
 * time-dependent output after client-only data has loaded (e.g. the active
 * season, which is fetched in an effect), never on the first paint.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])

  return now
}
