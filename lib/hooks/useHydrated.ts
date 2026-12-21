import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/**
 * False on the server and during hydration, true right after. Lets a
 * component render the exact server HTML first (no hydration mismatch) and
 * switch to client-only values (current time, countdowns) immediately after.
 */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
