import { fetchGloboStandings } from '@/lib/globo-esporte'
import { getActiveSeasonYear, getSeasonByYear } from '@/lib/season'
import { ensureTeamAliases } from '@/lib/teams'
import { type TeamPositionAPIResponse } from '@/types/api'
import { isPreseasonTable } from '@/utils/standings-table.utils'

/** Case/accent/whitespace-insensitive team name, for table comparisons. */
export const normalizeTeamName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const tableKey = (table: TeamPositionAPIResponse[]) =>
  table
    .map(
      (team) =>
        `${team.position}|${normalizeTeamName(team.name)}|${team.played}`
    )
    .sort()
    .join(';')

/**
 * Team names two tables may differ by and still be the same season's
 * table. Every season relegates 4 clubs and promotes 4, so a table of the
 * next season differs by at least 4; up to 2 covers a renamed club or a
 * spelling difference in a table typed by hand at the close.
 */
const MAX_DIFFERENT_TEAMS_SAME_SEASON = 2

/**
 * Whether two tables are the same league season, judged by their teams:
 * identical, or with at most MAX_DIFFERENT_TEAMS_SAME_SEASON names apart.
 * Positions and games played are ignored on purpose: a table frozen by
 * hand, a game played after the close or a points deduction changes them
 * without making it another season.
 */
export function isSameSeasonTable(
  a: TeamPositionAPIResponse[],
  b: TeamPositionAPIResponse[]
): boolean {
  if (a.length === 0 || a.length !== b.length) return false
  if (tableKey(a) === tableKey(b)) return true

  const namesOfB = new Set(b.map((team) => normalizeTeamName(team.name)))
  const shared = new Set(
    a
      .map((team) => normalizeTeamName(team.name))
      .filter((name) => namesOfB.has(name))
  ).size
  return a.length - shared <= MAX_DIFFERENT_TEAMS_SAME_SEASON
}

/**
 * True when `table` is the previous season's final table. The live source
 * keeps showing last year's finished table for months after a rollover,
 * until the new league starts; it must not be read as the new season's
 * table. An exact match is not required (see isSameSeasonTable): any small
 * difference used to make last year's table count as this year's.
 */
export async function isPreviousSeasonTable(
  table: TeamPositionAPIResponse[],
  year: number
): Promise<boolean> {
  const previous = await getSeasonByYear(year - 1)
  const frozen = previous?.finalStandings as TeamPositionAPIResponse[] | null
  if (!Array.isArray(frozen)) return false
  return isSameSeasonTable(frozen, table)
}

/**
 * Live table for `year`, or an empty table when the source has no games
 * for it yet:
 * - it still shows the previous season's final table, or
 * - it shows a pre-season table (every team on 0 games, all tied). That
 *   table may even belong to the NEXT season (the source rolls over as
 *   soon as a league ends), so it is never scored nor used to close.
 */
export async function getLiveStandings(
  year: number,
  options: { fresh?: boolean } = {}
): Promise<TeamPositionAPIResponse[]> {
  await ensureTeamAliases()
  const live = await fetchGloboStandings(options)
  if (isPreseasonTable(live)) return []
  return (await isPreviousSeasonTable(live, year)) ? [] : live
}

/**
 * Teams of `year` from the source's pre-season table (0 games), used only
 * as the season's team list for betting. Only for the active season while
 * it has not been played (UPCOMING/OPEN): for a LOCKED or FINISHED season a
 * 0-game table on the source is already the next season's.
 */
export async function getPreseasonTeams(
  year: number
): Promise<TeamPositionAPIResponse[]> {
  if (year !== (await getActiveSeasonYear())) return []

  const season = await getSeasonByYear(year)
  if (season?.status === 'LOCKED' || season?.status === 'FINISHED') return []

  const live = await fetchGloboStandings()
  return isPreseasonTable(live) ? live : []
}

/**
 * Returns the league table for a season, server-side.
 * - Finished seasons (or any season with a frozen table) read the snapshot.
 * - The active season is scraped live (empty until its league starts).
 * - Anything else has no table available.
 */
export async function getStandings(
  year: number
): Promise<TeamPositionAPIResponse[]> {
  // Whatever scores against this table compares names with the aliases.
  await ensureTeamAliases()
  const season = await getSeasonByYear(year)
  const frozen = season?.finalStandings as TeamPositionAPIResponse[] | null

  if (season?.status === 'FINISHED' && Array.isArray(frozen)) return frozen

  if (year === (await getActiveSeasonYear())) return getLiveStandings(year)

  if (Array.isArray(frozen)) return frozen

  throw new Error(`No standings available for season ${year}`)
}
