import { prisma } from '@/lib/prisma'
import { Season } from '@prisma/client'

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

/** Active season year, falling back to the calendar year if none is configured. */
export async function getActiveSeasonYear(): Promise<number> {
  const season = await getActiveSeason()
  return season?.year ?? new Date().getFullYear()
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

/** Thrown when a write targets a season that is frozen or not open yet. */
export class SeasonClosedError extends Error {
  constructor(year: number, status: string) {
    super(`Season ${year} is ${status}; bets can no longer be changed`)
    this.name = 'SeasonClosedError'
  }
}

/**
 * Year that bet writes go to: the active season, unless it is FINISHED
 * (results frozen) or UPCOMING (not open yet). LOCKED stays writable because
 * each group's own deadline, which may be later, decides from there.
 */
export async function getWritableSeasonYear(): Promise<number> {
  const season = await getActiveSeason()
  if (!season) return new Date().getFullYear()
  if (season.status === 'FINISHED' || season.status === 'UPCOMING') {
    throw new SeasonClosedError(season.year, season.status)
  }
  return season.year
}
