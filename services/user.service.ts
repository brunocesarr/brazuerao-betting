import { LocalStorageKeysCache } from '@/constants/local-storage.constants'
import { safePost } from '@/lib/api/safe-axios'
import {
  getErrorMessage,
  ValidationError,
  withAPIErrorHandling,
} from '@/lib/errors'
import { appBrazuerao } from '@/repositories/apiBrazuerao'
import localStorageService from '@/services/local-storage.service'
import { type AdminActionEntryAPIResponse } from '@/types/api'
import {
  type CurrentRequestBetGroup,
  type GroupSpecialSettings,
  type UserBetGroup,
} from '@/types/domain'
import axios from 'axios'

const API_SOURCE = 'Brazuerao API'

/** Result of finalizing a group's season ("finalizar o bolão"). */
export type FinalizeGroupSeasonResponse =
  | {
      ok: true
      year: number
      participants: number
      closedAt: string
      deadlineAt: string
      partialTable: boolean
    }
  | {
      ok: false
      /** SEASON_NOT_STARTED | ALREADY_FINALIZED | NO_TABLE | TABLE_INCOMPLETE */
      code?: string
      error: string
      missingMatches?: number
    }

/**
 * The user's groups used to be read from one cache key and written to
 * another (GET_USER_INFO): the cache never hit and the groups ended up in an
 * unrelated key. Groups are per user (the key was not) and change through
 * other people's actions (approvals, promotions, closed bets, finalized
 * seasons), so they are no longer cached. Stale entries are removed once.
 */
let legacyGroupCacheCleared = false
const clearLegacyGroupCache = () => {
  if (legacyGroupCacheCleared) return
  legacyGroupCacheCleared = true
  localStorageService.deleteItem(
    LocalStorageKeysCache.GET_BET_GROUPS_BY_USER_ID
  )
  localStorageService.deleteItem(LocalStorageKeysCache.GET_USER_INFO)
}

/**
 * Fetches current user info from the Brazuerão API
 */
async function getUserInfo() {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/user')
    return data
  }, `${API_SOURCE}/user`)
}

/**
 * Updates current user info from the Brazuerão API
 */
async function updateUserInfo(name: string) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.patch('/user', {
      name,
    })
    return data
  }, `${API_SOURCE}/user`)
}

/**
 * Fetches user's current groups from the Brazuerão API (always fresh)
 */
async function getBetGroupsByUserId() {
  clearLegacyGroupCache()

  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get('/user/groups')

    // The client does not throw on 4xx/5xx: an error body has no `groups`.
    if (!Array.isArray(data?.groups)) {
      throw new Error(data?.error ?? 'Falha ao obter os grupos do usuário.')
    }

    return data.groups as UserBetGroup[]
  }, `${API_SOURCE}/user/groups`)
}

/**
 * Create new group from the Brazuerão API
 */
async function createNewBetGroup(
  name: string,
  challenge: string | null | undefined,
  isPrivate: boolean,
  deadlineAt: Date,
  allowPublicViewing: boolean,
  rules: string[],
  special?: GroupSpecialSettings
) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.post('/user/groups', {
      name,
      challenge,
      isPrivate,
      deadlineAt,
      allowPublicViewing,
      rules,
      ...special,
    })
    return data as UserBetGroup
  }, `${API_SOURCE}/user/groups`)
}

/**
 * Leaves a group (the owner hands it over to another member first)
 */
async function leaveBetGroup(groupId: string) {
  return withAPIErrorHandling(async () => {
    await appBrazuerao.delete(`/user/groups/${groupId}`)
  }, `${API_SOURCE}/user/groups/${groupId}`)
}

/**
 * Deletes a group with all its history (owner only, typing its name)
 */
async function deleteBetGroup(groupId: string, confirmName: string) {
  return withAPIErrorHandling(async () => {
    await appBrazuerao.delete(`/user/groups/${groupId}?action=delete`, {
      data: { confirmName },
    })
  }, `${API_SOURCE}/user/groups/${groupId}`)
}

/**
 * Join group from the Brazuerão API
 */
async function joinBetGroup(groupId: string) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.post(`/user/groups/${groupId}`)
    return data as UserBetGroup
  }, `${API_SOURCE}/user/groups/${groupId}`)
}

/**
 * Update group info from the Brazuerão API
 */
async function updateBetGroup(
  groupId: string,
  name: string,
  challenge: string | null | undefined,
  deadlineAt: Date,
  isPrivate: boolean,
  allowPublicViewing: boolean,
  special?: GroupSpecialSettings
) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.patch(`/user/groups/${groupId}`, {
      name,
      challenge,
      deadlineAt,
      isPrivate,
      allowPublicViewing,
      ...special,
    })
    return data as UserBetGroup
  }, `${API_SOURCE}/user/groups/${groupId}`)
}

/**
 * Close the group's bets for the active season now (group admins)
 */
async function closeGroupBets(groupId: string) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.post(
      `/user/groups/${groupId}/close-bets`
    )
    return data as UserBetGroup
  }, `${API_SOURCE}/user/groups/${groupId}/close-bets`)
}

/**
 * Finalize the group's active season: freezes its ranking as the final
 * ranking of the year (group admins). `force` finalizes even with an
 * incomplete league table.
 */
async function finalizeGroupSeason(
  groupId: string,
  force = false
): Promise<FinalizeGroupSeasonResponse> {
  return withAPIErrorHandling(async () => {
    // Business refusals (409 with a `code`, e.g. TABLE_INCOMPLETE, or 403
    // OWNER_ONLY) are outcomes the UI acts on, not exceptions: read them
    // from the error body. Anything else still throws.
    const data = await appBrazuerao
      .post(`/user/groups/${groupId}/finalize`, { force })
      .then((response) => response.data)
      .catch((error: unknown) => {
        const body = axios.isAxiosError(error)
          ? error.response?.data
          : undefined
        if (body?.code) return body
        throw error
      })

    if (data?.finalized) {
      return {
        ok: true as const,
        year: data.year,
        participants: data.participants,
        closedAt: data.closedAt,
        deadlineAt: data.deadlineAt,
        partialTable: !!data.partialTable,
      }
    }
    return {
      ok: false as const,
      code: data?.code,
      error: data?.error ?? 'Falha ao finalizar o bolão do grupo.',
      missingMatches: data?.missingMatches,
    }
  }, `${API_SOURCE}/user/groups/${groupId}/finalize`)
}

/**
 * Promote a member to admin or demote an admin (group owner only)
 */
async function setGroupAdmin(
  groupId: string,
  userId: string,
  isAdmin: boolean
) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.patch(
      `/user/groups/${groupId}/admins`,
      {
        userId,
        isAdmin,
      }
    )
    return data.member as CurrentRequestBetGroup
  }, `${API_SOURCE}/user/groups/${groupId}/admins`)
}

/**
 * Fetch current requests for group from the Brazuerão API
 */
async function getCurrentRequestByBetGroup(groupId: string) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(`/user/groups/${groupId}/requests`)

    // The client does not throw on 4xx/5xx: an error body has no `requests`.
    if (!Array.isArray(data?.requests)) {
      throw new Error(
        data?.error ?? 'Falha ao obter dados dos participantes do grupo.'
      )
    }

    return data.requests as CurrentRequestBetGroup[]
  }, `${API_SOURCE}/user/groups/${groupId}/requests`)
}

/**
 * Updates user bet group from the Brazuerão API
 */
async function updateUserBetGroup(
  userId: string,
  groupId: string,
  statusId: string
) {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.patch(
      `/user/groups/${groupId}/requests`,
      {
        userId,
        statusId,
      }
    )
    return data.request as CurrentRequestBetGroup | null
  }, `${API_SOURCE}/user/groups/${groupId}/requests`)
}

/**
 * Lifts a rejection so the person may ask to join again (group admins)
 */
async function unblockGroupMember(groupId: string, userId: string) {
  return withAPIErrorHandling(async () => {
    await appBrazuerao.delete(`/user/groups/${groupId}/requests`, {
      data: { userId },
    })
  }, `${API_SOURCE}/user/groups/${groupId}/requests`)
}

/**
 * The group's admin log, newest first (group admins)
 */
async function getGroupAdminActions(
  groupId: string,
  before?: string
): Promise<AdminActionEntryAPIResponse[]> {
  return withAPIErrorHandling(async () => {
    const { data } = await appBrazuerao.get(
      `/user/groups/${groupId}/admin-actions`,
      { params: before ? { before } : undefined }
    )
    if (!data || !Array.isArray(data.actions)) {
      throw new Error(data?.error ?? 'Falha ao carregar o histórico.')
    }
    return data.actions
  }, `${API_SOURCE}/user/groups/${groupId}/admin-actions`)
}

/**
 * Create new user from the Brazuerão API
 */
async function createNewUser(name: string, email: string, password: string) {
  try {
    const { data } = await safePost(appBrazuerao, '/register', {
      name,
      email,
      password,
    })
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ValidationError) {
      return {
        ok: false,
        error: error.message,
        fieldErrors: error.fieldErrors,
      }
    }

    return {
      ok: false,
      error: getErrorMessage(error),
    }
  }
}

export {
  closeGroupBets,
  createNewBetGroup,
  createNewUser,
  deleteBetGroup,
  finalizeGroupSeason,
  getBetGroupsByUserId,
  getCurrentRequestByBetGroup,
  getGroupAdminActions,
  getUserInfo,
  joinBetGroup,
  leaveBetGroup,
  setGroupAdmin,
  unblockGroupMember,
  updateBetGroup,
  updateUserBetGroup,
  updateUserInfo,
}
