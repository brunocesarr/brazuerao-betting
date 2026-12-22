import { withAPIErrorHandling } from '@/lib/errors'
import { appBrazuerao } from '@/repositories/apiBrazuerao'
import localStorageService from '@/services/local-storage.service'
import { type TeamPositionAPIResponse } from '@/types/api'
import { registerTeamAliases } from '@/utils/team-name.utils'

/** League table for the active season, as shown on the home page. */
export interface ActiveSeasonStandings {
  /**
   * Season the table belongs to. Can be the previous year while the new
   * league has not started yet (its frozen final table is shown instead).
   */
  year: number
  /** Every team played all rounds: this is a final table. */
  isFinal: boolean
  table: TeamPositionAPIResponse[]
}

/** Where the betting team list comes from (see lib/season-teams). */
export type SeasonTeamsSource =
  'final' | 'live' | 'admin' | 'provisional' | 'none'

/** Teams of the active season, used to build the betting list. */
export interface ActiveSeasonTeams {
  year: number
  /** Season the teams come from (year - 1 when the list is provisional). */
  sourceYear: number
  source: SeasonTeamsSource
  teams: TeamPositionAPIResponse[]
}

const STANDINGS_CACHE_KEY = 'home_active_season_standings'
const TEAMS_CACHE_KEY = 'betting_active_season_teams'
/** Same window as the server/CDN cache of the routes (s-maxage=300). */
const CACHE_TTL_SECONDS = 5 * 60

const SOURCES: SeasonTeamsSource[] = [
  'final',
  'live',
  'admin',
  'provisional',
  'none',
]

const toTeam = (raw: Record<string, unknown>): TeamPositionAPIResponse => ({
  position: Number(raw.position),
  played: Number(raw.played),
  name: String(raw.name ?? ''),
  shield: (raw.shield as string | undefined) ?? undefined,
})

export async function getActiveSeasonStandings(): Promise<ActiveSeasonStandings> {
  const cached = localStorageService.getItem<ActiveSeasonStandings>(
    STANDINGS_CACHE_KEY,
    CACHE_TTL_SECONDS
  )
  if (cached && Array.isArray(cached.table) && cached.table.length > 0) {
    return cached
  }

  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/brazilian-league', {
      params: { season: 'active' },
    })

    // The client does not throw on 4xx/5xx: validate the body shape.
    if (!data || !Array.isArray(data.table)) {
      throw new Error(
        data?.message ?? 'Falha ao carregar a tabela do Brasileirão.'
      )
    }

    const result: ActiveSeasonStandings = {
      year: Number(data.year),
      isFinal: !!data.isFinal,
      table: (data.table as Record<string, unknown>[]).map(toTeam),
    }

    if (result.table.length > 0) {
      localStorageService.setItem(STANDINGS_CACHE_KEY, result)
    }
    return result
  }, 'Brazuerao API/brazilian-league?season=active')
}

export async function getActiveSeasonTeams(): Promise<ActiveSeasonTeams> {
  const cached = localStorageService.getItem<ActiveSeasonTeams>(
    TEAMS_CACHE_KEY,
    CACHE_TTL_SECONDS
  )
  if (cached && Array.isArray(cached.teams) && cached.teams.length > 0) {
    return cached
  }

  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/seasons/active/teams')

    // The client does not throw on 4xx/5xx: validate the body shape.
    if (!data || !Array.isArray(data.teams)) {
      throw new Error(data?.error ?? 'Falha ao carregar os times da temporada.')
    }

    const source: SeasonTeamsSource = SOURCES.includes(data.source)
      ? data.source
      : 'none'

    const result: ActiveSeasonTeams = {
      year: Number(data.year),
      sourceYear: Number(data.sourceYear ?? data.year),
      source,
      teams: (data.teams as Record<string, unknown>[]).map(toTeam),
    }

    if (result.teams.length > 0) {
      localStorageService.setItem(TEAMS_CACHE_KEY, result)
    }
    return result
  }, 'Brazuerao API/seasons/active/teams')
}

/**
 * Loads the team aliases edited on /admin/teams into the browser's name
 * comparisons. Best-effort: without them the built-in list still applies.
 */
export async function loadTeamAliases(): Promise<void> {
  try {
    const { data } = await appBrazuerao.get('/teams/aliases')
    if (data && Array.isArray(data.aliases)) {
      registerTeamAliases(
        data.aliases.filter(
          (pair: unknown): pair is [string, string] =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            pair.every((value) => typeof value === 'string')
        )
      )
    }
  } catch {
    // Built-in aliases keep working.
  }
}
