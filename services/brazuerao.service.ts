import { DefaultValues, RequestStatusEnum } from '@/constants/constants'
import { LocalStorageKeysCache } from '@/constants/local-storage.constants'
import { isNotFoundError, withAPIErrorHandling } from '@/lib/errors'
import { appBrazuerao } from '@/repositories/apiBrazuerao'
import localStorageService from '@/services/local-storage.service'
import {
  type ActiveSeasonAPIResponse,
  type FinalStandingsAPIResponse,
  type GroupAchievementsAPIResponse,
  type GroupHistoryAPIResponse,
  type GroupScoringTableAPIResponse,
  type GroupSeasonRulesAPIResponse,
  type MergedLeaderboardAPIResponse,
  type SeasonRuleAPIResponse,
  type SeasonSummaryAPIResponse,
  type SecondHalfOverviewAPIResponse,
  type TeamPositionAPIResponse,
  type UserBetAPIResponse,
  type UserScoreAPIResponse,
} from '@/types/api'
import {
  type GroupRole,
  type LeaderboardEntry,
  type RequestStatus,
  type RuleBet,
  type UserBetGroup,
} from '@/types/domain'

const API_SOURCE = 'Brazuerao API'

/**
 * Maps raw team position data from API to standardized response format
 */
function mapTeamPositionData(
  raw: Record<string, unknown>
): TeamPositionAPIResponse {
  return {
    position: raw.position as number,
    played: raw.played as number,
    name: raw.team as string,
    shield: raw.shield as string | undefined,
  }
}
function mapTeamPositionDataGE(
  raw: Record<string, unknown>
): TeamPositionAPIResponse {
  return {
    position: raw.position as number,
    played: raw.played as number,
    name: raw.name as string,
    shield: raw.shield as string | undefined,
  }
}

/**
 * Fetches current user's score from the Brazuerão API
 */
async function getIndividualUserScore(
  season?: number
): Promise<UserScoreAPIResponse[]> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/score', { params: { season } })
    return data
  }, `${API_SOURCE}/score`)
}

/**
 * Fetches the active betting season (year, status, bets deadline)
 */
async function getActiveSeason(): Promise<ActiveSeasonAPIResponse> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/seasons/active')
    return data as ActiveSeasonAPIResponse
  }, `${API_SOURCE}/seasons/active`)
}

/**
 * Fetches every season the site has run (for season selectors)
 */
async function getSeasons(): Promise<SeasonSummaryAPIResponse[]> {
  try {
    return await withAPIErrorHandling(async () => {
      const { data } = await appBrazuerao.get('/seasons/list')
      return (data?.seasons ?? []) as SeasonSummaryAPIResponse[]
    }, `${API_SOURCE}/seasons/list`)
  } catch (error) {
    // An older API without this endpoint: no season list.
    if (isNotFoundError(error)) return []
    throw error
  }
}

/**
 * Fetches a group's season-by-season history
 */
async function getGroupHistory(
  groupId: string
): Promise<GroupHistoryAPIResponse> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(`/groups/${groupId}/history`)
    return data as GroupHistoryAPIResponse
  }, `${API_SOURCE}/groups/${groupId}/history`)
}

/**
 * A group's second-half mini-bolão: state, my bet and its ranking
 */
async function getSecondHalf(
  groupId: string,
  season: number
): Promise<SecondHalfOverviewAPIResponse> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(`/groups/${groupId}/second-half`, {
      params: { season },
    })

    // Defensive: the HTTP client does not throw on 4xx/5xx.
    if (
      !data ||
      typeof data.status !== 'string' ||
      !Array.isArray(data.ranking)
    ) {
      throw new Error(
        data?.error ?? 'Falha ao carregar o mini-bolão do 2º turno.'
      )
    }
    return data as SecondHalfOverviewAPIResponse
  }, `${API_SOURCE}/groups/${groupId}/second-half`)
}

/**
 * Saves my second-half bet in a group (active season, while open)
 */
async function saveSecondHalfBet(
  groupId: string,
  predictions: string[]
): Promise<{ predictions: string[]; updatedAt: string }> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.put(`/groups/${groupId}/second-half`, {
      predictions,
    })
    if (!data?.bet) {
      throw new Error(data?.error ?? 'Falha ao salvar o palpite do 2º turno.')
    }
    return data.bet
  }, `${API_SOURCE}/groups/${groupId}/second-half`)
}

/**
 * Medals and Hall of Fame of a group (closed seasons only)
 */
async function getGroupAchievements(
  groupId: string
): Promise<GroupAchievementsAPIResponse> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(`/groups/${groupId}/achievements`)

    // Defensive: the HTTP client does not throw on 4xx/5xx.
    if (
      !data ||
      !Array.isArray(data.awards) ||
      !Array.isArray(data.hallOfFame)
    ) {
      throw new Error(data?.error ?? 'Falha ao carregar as conquistas.')
    }
    return data as GroupAchievementsAPIResponse
  }, `${API_SOURCE}/groups/${groupId}/achievements`)
}

/**
 * Fetches Brazilian league standings for a given year
 */
async function getBrazilianLeague(
  year?: number
): Promise<TeamPositionAPIResponse[]> {
  const cacheRules = localStorageService.getItem<TeamPositionAPIResponse[]>(
    `${LocalStorageKeysCache.GET_STANDINGS}_${year ?? new Date().getFullYear()}`
  )
  if (cacheRules && cacheRules.length > 0) return cacheRules

  return withAPIErrorHandling(async () => {
    const targetYear = year ?? new Date().getFullYear()
    const { data } = await appBrazuerao.get(`/standings/${targetYear}`)
    const teams = (data?.data ?? []).map(mapTeamPositionData)
    localStorageService.setItem<TeamPositionAPIResponse[]>(
      `${LocalStorageKeysCache.GET_STANDINGS}_${year ?? new Date().getFullYear()}`,
      teams
    )
    return teams
  }, `${API_SOURCE}/standings`)
}

/**
 * Fetches Brazilian league Globo Esporte standings for a given year
 */
async function getBrazilianLeagueByGloboEsporte(): Promise<
  TeamPositionAPIResponse[]
> {
  const cacheRules = localStorageService.getItem<TeamPositionAPIResponse[]>(
    `${LocalStorageKeysCache.GET_STANDINGS_BY_GLOBO_ESPORTE}_${new Date().getFullYear()}`
  )
  if (cacheRules && cacheRules.length > 0) return cacheRules

  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(`/brazilian-league`)
    if (!data) return []
    const teams = data.map(mapTeamPositionDataGE)
    localStorageService.setItem<TeamPositionAPIResponse[]>(
      `${LocalStorageKeysCache.GET_STANDINGS_BY_GLOBO_ESPORTE}_${new Date().getFullYear()}`,
      teams
    )
    return teams
  }, `${API_SOURCE}/v1/brazilian-league`)
}

/**
 * Fetches all active scoring rules
 */
async function getAllBetRules(): Promise<RuleBet[]> {
  const cacheRules = localStorageService.getItem<RuleBet[]>(
    LocalStorageKeysCache.GET_ALL_RULES
  )
  if (cacheRules && cacheRules.length > 0) return cacheRules

  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/rules')
    localStorageService.setItem<RuleBet[]>(
      LocalStorageKeysCache.GET_ALL_RULES,
      data?.rules
    )
    return (data?.rules ?? []) as RuleBet[]
  }, `${API_SOURCE}/rules`)
}

/**
 * Fetches user's current bet from the Brazuerão API
 */
async function getBetByUserId() {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/bets')
    return data?.bets as UserBetAPIResponse[]
  }, `${API_SOURCE}/bets`)
}

/**
 * Saves user's predictions to the Brazuerão API
 */
async function saveUserBet(predictions: string[], groupId: string | null) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.post('/bets', {
      groupId,
      predictions,
    })
    return data?.bet as UserBetAPIResponse
  }, `${API_SOURCE}/bets`)
}

/**
 * Update groupId for default user's predictions to the Brazuerão API
 */
async function updateGroupIdForUserBet(groupId: string | null) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.patch('/bets', {
      groupId,
    })
    return data?.bet as UserBetAPIResponse
  }, `${API_SOURCE}/bets`)
}

/**
 * The group list used to be cached as the whole response object and read
 * back as an array, so the cache never hit. Groups are created and changed
 * by other users all the time, so the list is no longer cached; the stale
 * entry is removed once.
 */
let legacyAllGroupsCacheCleared = false

/**
 * Fetches current groups from the Brazuerão API (always fresh)
 */
async function getAllBetGroups(): Promise<UserBetGroup[]> {
  if (!legacyAllGroupsCacheCleared) {
    legacyAllGroupsCacheCleared = true
    localStorageService.deleteItem(LocalStorageKeysCache.GET_ALL_BET_GROUPS)
  }

  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/groups')

    // The client does not throw on 4xx/5xx: an error body has no `groups`.
    if (!Array.isArray(data?.groups)) {
      throw new Error(data?.error ?? 'Falha ao buscar grupos disponíveis')
    }

    return data.groups as UserBetGroup[]
  }, `${API_SOURCE}/groups`)
}

/**
 * Fetches current group roles from the Brazuerão API
 */
async function getAllGroupRoles(): Promise<GroupRole[]> {
  const cacheGroupRoles = localStorageService.getItem<GroupRole[]>(
    LocalStorageKeysCache.GET_ALL_BET_GROUP_ROLES
  )
  if (cacheGroupRoles && cacheGroupRoles.length > 0) {
    updateDefaultRoleValues(cacheGroupRoles)
    return cacheGroupRoles
  }

  return withAPIErrorHandling(async () => {
    if (DefaultValues.groupRoles.length > 0) {
      updateDefaultRoleValues(DefaultValues.groupRoles)
      return DefaultValues.groupRoles
    }
    const { data } = await appBrazuerao.get('/groups/roles')
    updateDefaultRoleValues(data.roles)
    localStorageService.setItem<GroupRole[]>(
      LocalStorageKeysCache.GET_ALL_BET_GROUP_ROLES,
      DefaultValues.groupRoles
    )
    return data.roles
  }, `${API_SOURCE}/groups/roles`)
}

function updateDefaultRoleValues(roles: GroupRole[]) {
  DefaultValues.groupRoles = roles
  DefaultValues.adminGroupRule = roles.find(
    (rule: GroupRole) => rule.name.toUpperCase() === 'ADMIN'
  )
}

/**
 * Fetches current request status from the Brazuerão API
 */
async function getAllRequestStatus(): Promise<RequestStatus[]> {
  const cacheRequestStatus = localStorageService.getItem<RequestStatus[]>(
    LocalStorageKeysCache.GET_ALL_REQUEST_STATUS
  )
  if (cacheRequestStatus && cacheRequestStatus.length > 0) {
    updateDefaultRequestStatus(cacheRequestStatus)
    return cacheRequestStatus
  }

  return withAPIErrorHandling(async () => {
    if (DefaultValues.requestStatus.length > 0) {
      updateDefaultRequestStatus(DefaultValues.requestStatus)
      return DefaultValues.requestStatus
    }
    const { data } = await appBrazuerao.get('/groups/request-status')
    updateDefaultRequestStatus(data.requestStatus)
    localStorageService.setItem<RequestStatus[]>(
      LocalStorageKeysCache.GET_ALL_REQUEST_STATUS,
      DefaultValues.requestStatus
    )
    return data.requestStatus
  }, `${API_SOURCE}/groups/request-status`)
}

function updateDefaultRequestStatus(requestStatus: RequestStatus[]) {
  DefaultValues.requestStatus = requestStatus
  DefaultValues.pendingRequestStatus = requestStatus.find(
    (status: RequestStatus) => status.status === RequestStatusEnum.pending
  )
  DefaultValues.approvedRequestStatus = requestStatus.find(
    (status: RequestStatus) => status.status === RequestStatusEnum.approved
  )
}

/**
 * Fetches current groups for leaderboard from the Brazuerão API
 */
async function getLeaderboardGroups(season?: number): Promise<UserBetGroup[]> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/leaderboard', {
      params: { season },
    })
    return data.groups
  }, `${API_SOURCE}/groups`)
}

/**
 * Temporary ranking joining several groups. `rules`: 'own' keeps each
 * group's points; a group id re-scores every bet with that group's rules.
 * Never cached: it is built on demand and nothing is stored.
 */
async function getMergedLeaderboard(
  groupIds: string[],
  season: number,
  rules: string
): Promise<MergedLeaderboardAPIResponse> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/leaderboard/merged', {
      params: { groups: groupIds.join(','), season, rules },
    })
    return data
  }, `${API_SOURCE}/leaderboard/merged`)
}

/**
 * Fetches current groups for leaderboard from the Brazuerão API
 */
async function getScoreForLeaderboardGroup(
  groupId: string,
  season?: number
): Promise<LeaderboardEntry[]> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(`/leaderboard/${groupId}`, {
      params: { season },
    })
    return data
  }, `${API_SOURCE}/leaderboard/${groupId}`)
}

/**
 * Table a group's ranking is scored against: final once closed, live while
 * open. Never cached on the device: the live table changes every round.
 */
async function getGroupScoringTable(
  groupId: string,
  season: number
): Promise<GroupScoringTableAPIResponse> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(`/leaderboard/${groupId}/table`, {
      params: { season },
    })

    // Defensive: the HTTP client does not throw on 4xx/5xx.
    if (!data || !Array.isArray(data.table)) {
      throw new Error(data?.error ?? 'Falha ao carregar a tabela do grupo.')
    }
    return data as GroupScoringTableAPIResponse
  }, `${API_SOURCE}/leaderboard/${groupId}/table`)
}

/**
 * Final table a group's season was scored against (closed seasons only)
 */
async function getGroupFinalStandings(
  groupId: string,
  season: number
): Promise<FinalStandingsAPIResponse> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(
      `/leaderboard/${groupId}/standings`,
      { params: { season } }
    )

    // Defensive: validate the body shape.
    if (!data || !Array.isArray(data.table)) {
      throw new Error(data?.error ?? 'Falha ao carregar a classificação final.')
    }
    return data as FinalStandingsAPIResponse
  }, `${API_SOURCE}/leaderboard/${groupId}/standings`)
}

/**
 * Rules a group was scored with in a season (frozen snapshot)
 */
async function getLeaderboardGroupRules(
  groupId: string,
  season: number
): Promise<SeasonRuleAPIResponse[]> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(`/leaderboard/${groupId}/rules`, {
      params: { season },
    })

    // Defensive: validate the body shape.
    if (!data || !Array.isArray(data.rules)) {
      throw new Error(data?.error ?? 'Falha ao carregar as regras do grupo.')
    }
    return (data as GroupSeasonRulesAPIResponse).rules
  }, `${API_SOURCE}/leaderboard/${groupId}/rules`)
}

export {
  getActiveSeason,
  getAllBetGroups,
  getAllBetRules,
  getAllGroupRoles,
  getAllRequestStatus,
  getBetByUserId,
  getBrazilianLeague,
  getBrazilianLeagueByGloboEsporte,
  getGroupAchievements,
  getGroupFinalStandings,
  getGroupHistory,
  getGroupScoringTable,
  getIndividualUserScore,
  getLeaderboardGroupRules,
  getLeaderboardGroups,
  getMergedLeaderboard,
  getScoreForLeaderboardGroup,
  getSeasons,
  getSecondHalf,
  saveSecondHalfBet,
  saveUserBet,
  updateGroupIdForUserBet,
}
