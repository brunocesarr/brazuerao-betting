import { type ActiveSeasonAPIResponse } from '@/types/api'

/**
 * What the home page is "about" right now, derived from the active season:
 * - open: bets accepted (countdown to the deadline)
 * - live: bets closed, league in progress
 * - finished: season closed, final rankings frozen
 * - upcoming: next season not open yet (or none configured)
 */
export type HomePhase = 'loading' | 'open' | 'live' | 'finished' | 'upcoming'

interface HomePhaseInput {
  isLoading: boolean
  season: ActiveSeasonAPIResponse | null
  betsCloseAt: Date | null
  now: number
}

export function getHomePhase({
  isLoading,
  season,
  betsCloseAt,
  now,
}: HomePhaseInput): HomePhase {
  if (isLoading) return 'loading'
  if (!season) return 'upcoming'

  switch (season.status) {
    case 'OPEN':
      // The cron locks the season once a day: until it runs, an OPEN season
      // whose deadline already passed is effectively "live".
      return betsCloseAt && betsCloseAt.getTime() > now ? 'open' : 'live'
    case 'LOCKED':
      return 'live'
    case 'FINISHED':
      return 'finished'
    default:
      return 'upcoming'
  }
}

/** Main call to action (one per block). */
export const CTA_PRIMARY =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-yellow-400 px-6 py-3.5 text-base font-bold text-gray-900 shadow-lg shadow-yellow-500/20 transition-all duration-200 hover:-translate-y-0.5 hover:bg-yellow-300 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200 focus-visible:ring-offset-2 focus-visible:ring-offset-primary-900'

/** Secondary action, visually lighter than the primary one. */
export const CTA_SECONDARY =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3.5 text-base font-semibold text-white backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60'

/** "1º", "2º"... */
export const ordinal = (position: number) => `${position}º`
