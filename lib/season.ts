import { prisma } from '@/lib/prisma'
import { currentYearInBrazil, isSeasonYearStarted } from '@/lib/timezone'
import { type Season } from '@prisma/client'

/**
 * Server-side season helpers. The "active" season is the single cycle the
 * site currently revolves around (home page, betting, default leaderboard).
 *
 * Resolution order: newest OPEN season, else newest LOCKED, else the newest
 * season of any status. Returns null only if no season row exists yet.
 */
export async function getActiveSeason(): Promise<Season | null> {
  for (const status of ['OPEN', 'LOCKED'] as const) {
    const season = await prisma.season.findFirst({
      where: { status },
      orderBy: { year: 'desc' },
    })
    if (season) return season
  }
  return prisma.season.findFirst({ orderBy: { year: 'desc' } })
}

/** Active season year, falling back to the calendar year (Brasília) if none is configured. */
export async function getActiveSeasonYear(
  now: Date = new Date()
): Promise<number> {
  const season = await getActiveSeason()
  return season?.year ?? currentYearInBrazil(now)
}

export async function getSeasonByYear(year: number): Promise<Season | null> {
  return prisma.season.findUnique({ where: { year } })
}

/** Parses a `season` query param, defaulting to the active season. */
export async function resolveSeasonYear(param: string | null): Promise<number> {
  if (param != null) {
    const year = parseInt(param)
    if (Number.isInteger(year) && year > 0) return year
  }
  return getActiveSeasonYear()
}

/**
 * Status as users should see it. A season whose calendar year has not
 * started yet is never open for bets, even if the row says OPEN/LOCKED
 * (legacy data or a forced rollover): it is reported as UPCOMING.
 */
export function effectiveSeasonStatus(
  season: Pick<Season, 'year' | 'status'>,
  now: Date = new Date()
): Season['status'] {
  if (season.status !== 'FINISHED' && !isSeasonYearStarted(season.year, now)) {
    return 'UPCOMING'
  }
  return season.status
}

/** Thrown when a write targets a season that is frozen or not open yet. */
export class SeasonClosedError extends Error {
  constructor(year: number, status: string) {
    super(`Season ${year} is ${status}; bets can no longer be changed`)
    this.name = 'SeasonClosedError'
  }
}

/**
 * Year that bet writes go to: the active season, unless it is FINISHED
 * (results frozen) or UPCOMING (not open yet, including a season whose
 * calendar year has not started). LOCKED stays writable because each
 * group's own deadline, which may be later, decides from there.
 */
export async function getWritableSeasonYear(
  now: Date = new Date()
): Promise<number> {
  const season = await getActiveSeason()
  if (!season) return currentYearInBrazil(now)

  const status = effectiveSeasonStatus(season, now)
  if (status === 'FINISHED' || status === 'UPCOMING') {
    throw new SeasonClosedError(season.year, status)
  }
  return season.year
}
