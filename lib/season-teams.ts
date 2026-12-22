import { getActiveSeasonYear, getSeasonByYear } from '@/lib/season'
import { getPreseasonTeams, getStandings } from '@/lib/standings'
import { ensureTeamAliases } from '@/lib/teams'
import { type TeamPositionAPIResponse } from '@/types/api'
import { normalizeTeamName } from '@/utils/team-name.utils'

/**
 * Teams taking part in a season, used to build the betting list.
 *
 * - final:       the season is FINISHED (its frozen final table)
 * - live:        the season's own table on the source: its live table once
 *                the league started, or its pre-season table (0 games)
 * - admin:       list published by an admin (Season.teams)
 * - provisional: previous season's final table (promoted/relegated teams
 *                not updated yet)
 * - none:        nothing available
 */
export type SeasonTeamsSource =
  'final' | 'live' | 'admin' | 'provisional' | 'none'

export interface SeasonTeams {
  /** Season the list is for. */
  year: number
  /** Season the teams actually come from (year - 1 when provisional). */
  sourceYear: number
  source: SeasonTeamsSource
  teams: TeamPositionAPIResponse[]
}

export interface SeasonTeamEntry {
  name: string
  shield?: string
}

/** Reads the Season.teams JSON column defensively. */
export const parseSeasonTeams = (value: unknown): SeasonTeamEntry[] => {
  if (!Array.isArray(value)) return []

  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const { name, shield } = item as Record<string, unknown>
    if (typeof name !== 'string' || name.trim() === '') return []
    return [
      {
        name: name.trim(),
        ...(typeof shield === 'string' && shield ? { shield } : {}),
      },
    ]
  })
}

const asTable = (value: unknown): TeamPositionAPIResponse[] =>
  Array.isArray(value) ? (value as TeamPositionAPIResponse[]) : []

/** Only these lists are trusted to validate bets. */
export const isOfficialTeamList = (source: SeasonTeamsSource) =>
  source === 'live' || source === 'admin'

/** Predictions that are not part of `teams` (accent/case-insensitive). */
export const findUnknownTeams = (
  predictions: string[],
  teams: TeamPositionAPIResponse[]
): string[] => {
  const known = new Set(teams.map((team) => normalizeTeamName(team.name)))
  return predictions.filter((name) => !known.has(normalizeTeamName(name)))
}

export async function getSeasonTeams(yearArg?: number): Promise<SeasonTeams> {
  await ensureTeamAliases()
  const year = yearArg ?? (await getActiveSeasonYear())
  const season = await getSeasonByYear(year)

  // 1. Finished season: its frozen final table.
  const frozen = asTable(season?.finalStandings)
  if (season?.status === 'FINISHED' && frozen.length > 0) {
    return { year, sourceYear: year, source: 'final', teams: frozen }
  }

  // 2. The season's own live table (empty while the source still shows the
  //    previous season's final table or a pre-season table).
  const live = await getStandings(year).catch(() => [])
  if (live.length > 0) {
    return { year, sourceYear: year, source: 'live', teams: live }
  }

  // 2b. The source already publishes this season's pre-season table (every
  //     team on 0 games): the official team list, promoted teams included.
  //     Positions only follow the page order, which is fine for a list.
  const preseason = await getPreseasonTeams(year).catch(() => [])
  if (preseason.length > 0) {
    return { year, sourceYear: year, source: 'live', teams: preseason }
  }

  const previous = await getSeasonByYear(year - 1)
  const previousTable = asTable(previous?.finalStandings)

  // 3. Teams published by an admin. Shields are reused from last season.
  const published = parseSeasonTeams(season?.teams)
  if (published.length > 0) {
    const shields = new Map(
      previousTable.map((team) => [normalizeTeamName(team.name), team.shield])
    )
    return {
      year,
      sourceYear: year,
      source: 'admin',
      teams: published.map((team, index) => ({
        position: index + 1,
        played: 0,
        name: team.name,
        shield: team.shield ?? shields.get(normalizeTeamName(team.name)),
      })),
    }
  }

  // 4. Provisional: last season's final table.
  if (previousTable.length > 0) {
    return {
      year,
      sourceYear: year - 1,
      source: 'provisional',
      teams: previousTable,
    }
  }

  return { year, sourceYear: year, source: 'none', teams: [] }
}
