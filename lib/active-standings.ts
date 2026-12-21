import { getActiveSeasonYear, getSeasonByYear } from '@/lib/season'
import { isTableComplete } from '@/lib/season-lifecycle'
import { getStandings } from '@/lib/standings'
import { type TeamPositionAPIResponse } from '@/types/api'

/** League table for the active season, as shown on the home page. */
export interface ActiveSeasonTable {
  /** Season the table belongs to (can be the previous one, see below). */
  year: number
  /** Every team played all rounds: this is a final table. */
  isFinal: boolean
  table: TeamPositionAPIResponse[]
}

/**
 * Table for the active season, server-side:
 * - the live table once the season's league has started;
 * - before that (previous season's table or pre-season table on the
 *   source), the previous season's frozen final table, labelled with its
 *   own year;
 * - the frozen table when the active season is already FINISHED.
 *
 * Shared by GET /api/brazilian-league?season=active and the home page
 * (rendered on the server).
 */
export async function getActiveSeasonTable(): Promise<ActiveSeasonTable> {
  const year = await getActiveSeasonYear()
  const table = await getStandings(year)

  if (table.length > 0) {
    return { year, isFinal: isTableComplete(table), table }
  }

  const previous = await getSeasonByYear(year - 1)
  const frozen = previous?.finalStandings as TeamPositionAPIResponse[] | null
  if (
    previous?.status === 'FINISHED' &&
    Array.isArray(frozen) &&
    frozen.length > 0
  ) {
    return { year: year - 1, isFinal: true, table: frozen }
  }

  return { year, isFinal: false, table: [] }
}
