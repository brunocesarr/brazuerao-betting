'use client'

import { getActiveSeason } from '@/services/brazuerao.service'
import { type ActiveSeasonAPIResponse } from '@/types/api'
import { createContext, useContext, useEffect, useState } from 'react'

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

export function SeasonProvider({ children }: { children: React.ReactNode }) {
  const [season, setSeason] = useState<ActiveSeasonAPIResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    getActiveSeason()
      .then(setSeason)
      .catch((error) => console.error('Failed to fetch active season:', error))
      .finally(() => setIsLoading(false))
  }, [])

  return (
    <SeasonContext.Provider
      value={{
        season,
        year: season?.year ?? new Date().getFullYear(),
        betsCloseAt: season ? new Date(season.betsCloseAt) : null,
        isLoading,
      }}
    >
      {children}
    </SeasonContext.Provider>
  )
}

export function useSeason() {
  const context = useContext(SeasonContext)
  if (!context) throw new Error('useSeason must be used within SeasonProvider')
  return context
}
