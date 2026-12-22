'use client'

import { useHydrated } from '@/lib/hooks/useHydrated'
import { getActiveSeason } from '@/services/brazuerao.service'
import { loadTeamAliases } from '@/services/standings.service'
import { type ActiveSeasonAPIResponse } from '@/types/api'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'

interface SeasonContextType {
  /** Active season as configured on the server, or null while loading/failed. */
  season: ActiveSeasonAPIResponse | null
  /** Active season year; falls back to the calendar year until loaded. */
  year: number
  /** Bets close date of the active season, if known. */
  betsCloseAt: Date | null
  isLoading: boolean
}

const SeasonContext = createContext<SeasonContextType | undefined>(undefined)

const isSeason = (value: unknown): value is ActiveSeasonAPIResponse =>
  !!value &&
  typeof (value as ActiveSeasonAPIResponse).year === 'number' &&
  typeof (value as ActiveSeasonAPIResponse).betsCloseAt === 'string'

const sameSeason = (
  a: ActiveSeasonAPIResponse | null,
  b: ActiveSeasonAPIResponse
) =>
  !!a &&
  a.year === b.year &&
  a.status === b.status &&
  a.betsCloseAt === b.betsCloseAt

/**
 * The server-provided season may be a few minutes old (cached page). The
 * only transition the client can tell on its own is the bets deadline.
 */
const fixStaleDeadline = (
  season: ActiveSeasonAPIResponse
): ActiveSeasonAPIResponse =>
  season.status === 'OPEN' && Date.parse(season.betsCloseAt) <= Date.now()
    ? { ...season, status: 'LOCKED' }
    : season

/**
 * Active season for the whole app.
 *
 * `initialSeason` comes from the root layout (server), so pages no longer
 * wait for a /api/seasons/active round trip before they can load their own
 * data. It is exposed only after hydration: countdowns and "bets open"
 * badges depend on the current time, and server time ≠ phone time would
 * break hydration. The year is time-independent, so it is exposed at once.
 *
 * The request still runs in the background: it refreshes a cached value
 * and it is what opens the new season at 00:00 BRT on Jan 1.
 */
export function SeasonProvider({
  children,
  initialSeason = null,
}: {
  children: React.ReactNode
  initialSeason?: ActiveSeasonAPIResponse | null
}) {
  const hydrated = useHydrated()
  const [season, setSeason] = useState<ActiveSeasonAPIResponse | null>(() =>
    initialSeason ? fixStaleDeadline(initialSeason) : null
  )
  const [isFetching, setIsFetching] = useState(true)

  useEffect(() => {
    let active = true

    // Team spellings edited by site admins (no deploy needed).
    void loadTeamAliases()

    getActiveSeason()
      .then((fresh) => {
        if (!active || !isSeason(fresh)) return
        // Same data: keep the object, so consumers do not re-render/reload.
        setSeason((previous) =>
          sameSeason(previous, fresh) ? previous : fresh
        )
      })
      .catch((error) => console.error('Failed to fetch active season:', error))
      .finally(() => {
        if (active) setIsFetching(false)
      })

    return () => {
      active = false
    }
  }, [])

  const value = useMemo<SeasonContextType>(() => {
    const visible = hydrated ? season : null
    return {
      season: visible,
      year: season?.year ?? new Date().getFullYear(),
      betsCloseAt: visible ? new Date(visible.betsCloseAt) : null,
      isLoading: !hydrated || (!season && isFetching),
    }
  }, [hydrated, season, isFetching])

  return (
    <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>
  )
}

export function useSeason() {
  const context = useContext(SeasonContext)
  if (!context) throw new Error('useSeason must be used within SeasonProvider')
  return context
}
