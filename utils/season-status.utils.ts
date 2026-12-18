import { type ActiveSeasonAPIResponse } from '@/types/api'

/**
 * Season phase as shown in the site chrome (navbar/footer).
 * Pure functions: `now` is passed in so callers control re-rendering.
 */

export type SeasonTone = 'open' | 'urgent' | 'live' | 'finished' | 'upcoming'

export interface SeasonBadge {
  tone: SeasonTone
  /** Short label, e.g. "Apostas abertas". */
  label: string
  /** Extra info, e.g. "fecha em 3d 4h". */
  detail: string | null
  /** True while the season-wide bets deadline is still open. */
  betsOpen: boolean
  /** Season-wide bets deadline, when valid. */
  deadline: Date | null
}

const TIME_ZONE = 'America/Sao_Paulo'
const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS

/** Below this, the deadline is highlighted as urgent. */
export const URGENT_WINDOW_MS = 2 * DAY_MS

const deadlineFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

/** "28 de jan., 17:59" in Brasília time. */
export const formatDeadline = (date: Date) => deadlineFormatter.format(date)

/** Compact countdown: "3d 4h", "5h 20min", "12min" (never below 1min). */
export function formatRemaining(ms: number): string {
  const totalMinutes = Math.max(1, Math.floor(ms / MINUTE_MS))
  const days = Math.floor(totalMinutes / (24 * 60))
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
  const minutes = totalMinutes % 60

  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}min` : `${hours}h`
  return `${minutes}min`
}

const liveBadge = (deadline: Date | null): SeasonBadge => ({
  tone: 'live',
  label: 'Bola rolando',
  detail: 'acompanhe o ranking',
  betsOpen: false,
  deadline,
})

/**
 * Badge for the active season, or null while it is loading/unknown.
 * Note: groups may have their own (later) deadlines; this reflects the
 * season-wide one only.
 */
export function getSeasonBadge(
  season: ActiveSeasonAPIResponse | null,
  now: number
): SeasonBadge | null {
  if (!season) return null

  const parsed = new Date(season.betsCloseAt)
  const deadline = Number.isNaN(parsed.getTime()) ? null : parsed

  switch (season.status) {
    case 'OPEN': {
      const remaining = deadline ? deadline.getTime() - now : 0
      if (deadline && remaining > 0) {
        const urgent = remaining <= URGENT_WINDOW_MS
        return {
          tone: urgent ? 'urgent' : 'open',
          label: urgent ? 'Reta final!' : 'Apostas abertas',
          detail: `fecha em ${formatRemaining(remaining)}`,
          betsOpen: true,
          deadline,
        }
      }
      // Deadline passed; the daily cron has not locked the season yet.
      return liveBadge(deadline)
    }
    case 'LOCKED':
      return liveBadge(deadline)
    case 'FINISHED':
      return {
        tone: 'finished',
        label: 'Temporada encerrada',
        detail: 'veja os campeões',
        betsOpen: false,
        deadline,
      }
    case 'UPCOMING':
      return {
        tone: 'upcoming',
        label: 'Temporada em breve',
        detail: null,
        betsOpen: false,
        deadline,
      }
    default:
      return null
  }
}
