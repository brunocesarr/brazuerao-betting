import { fetchGloboStandings } from '@/lib/globo-esporte'
import { getActiveSeasonYear, getSeasonByYear } from '@/lib/season'
import { type TeamPositionAPIResponse } from '@/types/api'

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
 * True when `table` is the previous season's frozen final table. The live
 * source keeps showing last year's finished table for months after a
 * rollover, until the new league starts; it must not be read as the new
 * season's table.
 */
export async function isPreviousSeasonTable(
  table: TeamPositionAPIResponse[],
  year: number
): Promise<boolean> {
  const previous = await getSeasonByYear(year - 1)
  const frozen = previous?.finalStandings as TeamPositionAPIResponse[] | null
  if (!Array.isArray(frozen) || frozen.length !== table.length) return false
  return tableKey(frozen) === tableKey(table)
}

/**
 * Live table for `year`, or an empty table while the source still shows the
 * previous season (the new league has not started yet).
 */
export async function getLiveStandings(
  year: number,
  options: { fresh?: boolean } = {}
): Promise<TeamPositionAPIResponse[]> {
  const live = await fetchGloboStandings(options)
  return (await isPreviousSeasonTable(live, year)) ? [] : live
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
  const season = await getSeasonByYear(year)
  const frozen = season?.finalStandings as TeamPositionAPIResponse[] | null

  if (season?.status === 'FINISHED' && Array.isArray(frozen)) return frozen

  if (year === (await getActiveSeasonYear())) return getLiveStandings(year)

  if (Array.isArray(frozen)) return frozen

  throw new Error(`No standings available for season ${year}`)
}
