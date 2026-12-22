'use client'

import { LoadingState } from '@/components/shared/LoadingState'
import { useToast } from '@/lib/contexts/ToastContext'
import { isAuthenticationError, isNotFoundError } from '@/lib/errors'
import { useSessionRefresh } from '@/lib/hooks/useSessionRefresh'
import { getBetByUserId, saveUserBet } from '@/services/brazuerao.service'
import {
  closeGroupBets as closeGroupBetsRequest,
  createNewBetGroup,
  deleteBetGroup,
  finalizeGroupSeason as finalizeGroupSeasonRequest,
  type FinalizeGroupSeasonResponse,
  getBetGroupsByUserId,
  getCurrentRequestByBetGroup,
  getUserInfo,
  joinBetGroup,
  leaveBetGroup,
  setGroupAdmin as setGroupAdminRequest,
  updateBetGroup,
  updateUserBetGroup,
  updateUserInfo,
} from '@/services/user.service'
import { type UserBetAPIResponse, type UserProfile } from '@/types'
import {
  type CurrentRequestBetGroup,
  type GroupSpecialSettings,
  type UserBetGroup,
} from '@/types/domain'
import { signOut, useSession } from 'next-auth/react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useRequireAuth } from '../hooks/useRequireAuth'

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

interface AuthContextType {
  // State
  user: UserProfile | null
  userGroups: UserBetGroup[]
  userBets: UserBetAPIResponse[]
  isLoading: boolean
  /** An action is running; the page stays mounted. */
  isSaving: boolean

  // User Actions
  updateProfile: (name: string) => Promise<boolean>

  // Group Actions
  createNewGroup: (params: CreateGroupParams) => Promise<UserBetGroup | null>
  updateGroupInfo: (params: UpdateGroupParams) => Promise<UserBetGroup | null>
  /** Deletes the group with all its history (owner, typing its name). */
  deleteGroup: (groupId: string, confirmName: string) => Promise<boolean>
  /** Leaves the group; the owner hands it over to another member. */
  leaveGroup: (groupId: string) => Promise<boolean>
  joinGroup: (groupId: string) => Promise<boolean>
  closeGroupBets: (groupId: string) => Promise<UserBetGroup | null>
  /**
   * Freezes the group's ranking for the active season. Returns the outcome;
   * a TABLE_INCOMPLETE result is not toasted, so the UI can ask to force.
   */
  finalizeGroupSeason: (
    groupId: string,
    force?: boolean
  ) => Promise<FinalizeGroupSeasonResponse | null>

  // Request Management
  getCurrentRequests: (groupId: string) => Promise<CurrentRequestBetGroup[]>
  handleCurrentRequest: (
    userId: string,
    groupId: string,
    statusId: string
  ) => Promise<CurrentRequestBetGroup | null>
  setGroupAdmin: (
    groupId: string,
    userId: string,
    isAdmin: boolean
  ) => Promise<CurrentRequestBetGroup | null>

  // Bet Actions
  saveMyBet: (predictions: string[], groupId: string | null) => Promise<boolean>
}

interface CreateGroupParams extends GroupSpecialSettings {
  name: string
  challenge?: string | null
  isPrivate: boolean
  deadlineAt: Date
  allowPublicViewing: boolean
  rules: string[]
}

/** Extra-rule fields left out keep the season's settings (locked after the deadline). */
interface UpdateGroupParams extends GroupSpecialSettings {
  groupId: string
  name: string
  challenge?: string | null
  deadlineAt: Date
  isPrivate: boolean
  allowPublicViewing: boolean
}

// ============================================================================
// CONSTANTS
// ============================================================================

const ERROR_MESSAGES = {
  FETCH_USER: 'Falha ao obter dados do usuário.',
  FETCH_USER_DATA: 'Falha ao obter os dados do usuário.',
  UPDATE_USER: 'Falha ao atualizar os dados do usuário.',
  EMPTY_NAME: 'Nome não pode estar vazio.',
  CREATE_GROUP: 'Falha ao criar novo grupo.',
  UPDATE_GROUP: 'Falha ao atualizar as informações do grupo.',
  DELETE_GROUP: 'Falha ao deletar o grupo.',
  LEAVE_GROUP: 'Falha ao sair do grupo.',
  JOIN_GROUP: 'Falha ao incluir no grupo.',
  CLOSE_BETS: 'Falha ao encerrar as apostas do grupo.',
  FINALIZE_SEASON: 'Falha ao finalizar o bolão do grupo.',
  FETCH_REQUESTS: 'Falha ao obter dados dos participantes do grupo.',
  HANDLE_REQUEST: 'Falha ao processar solicitação.',
  SET_ADMIN: 'Falha ao alterar o administrador do grupo.',
  SAVE_BET: 'Falha ao salvar a aposta.',
} as const

const SUCCESS_MESSAGES = {
  UPDATE_USER: 'Dados do usuário atualizados com sucesso.',
  CREATE_GROUP: 'Novo grupo criado com sucesso.',
  UPDATE_GROUP: 'Atualização feita com sucesso.',
  DELETE_GROUP: 'Grupo deletado com sucesso.',
  LEAVE_GROUP: 'Você saiu do grupo.',
  JOIN_GROUP: 'Inclusão no grupo feita com sucesso.',
  CLOSE_BETS: 'Apostas do grupo encerradas com sucesso.',
  HANDLE_REQUEST: 'Ação realizada com sucesso.',
  ADD_ADMIN: 'Participante promovido a administrador.',
  REMOVE_ADMIN: 'Administrador removido com sucesso.',
  SAVE_BET: 'Aposta salva com sucesso.',
} as const

// ============================================================================
// CONTEXT
// ============================================================================

const AuthContext = createContext<AuthContextType | undefined>(undefined)

// ============================================================================
// PROVIDER
// ============================================================================

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { status } = useSession()
  const { showToast } = useToast()
  const { refreshSession } = useSessionRefresh()
  useRequireAuth()

  // State
  const [user, setUser] = useState<UserProfile | null>(null)
  const [userGroups, setUserGroups] = useState<UserBetGroup[]>([])
  const [userBets, setUserBets] = useState<UserBetAPIResponse[]>([])
  const [isLoading, setIsLoading] = useState(true)
  /**
   * An action (save, create, leave...) is running. Kept apart from
   * `isLoading`: the provider shows a full-screen loader while loading,
   * which unmounted the whole page on every save (an open modal lost what
   * was typed when the request failed).
   */
  const [isSaving, setIsSaving] = useState(false)

  // ============================================================================
  // AUTHENTICATION HANDLING
  // ============================================================================

  /**
   * Handle authentication status changes
   * No redirect - let individual pages handle their own protection
   */
  useEffect(() => {
    // Wait for session to be determined
    if (status === 'loading') {
      setIsLoading(true)
      return
    }

    if (status === 'unauthenticated') {
      // Clear state but don't redirect
      setUser(null)
      setUserGroups([])
      setUserBets([])
      setIsLoading(false)
    } else if (status === 'authenticated') {
      fetchProfile()
    }
  }, [status])

  /**
   * Fetch user groups and bets when user changes
   */
  useEffect(() => {
    if (user) {
      fetchUserData()
    } else {
      setUserGroups([])
      setUserBets([])
    }
  }, [user?.id])

  // ============================================================================
  // DATA FETCHING
  // ============================================================================

  /**
   * Fetch authenticated user's profile
   */
  const fetchProfile = useCallback(async () => {
    try {
      setIsLoading(true)
      const userInfo = await getUserInfo()
      setUser(userInfo)
    } catch (err) {
      handleError(err, ERROR_MESSAGES.FETCH_USER)
      setUser(null)
      // Only an invalid session (401) or a deleted account (404) logs out.
      // A timeout or a dropped connection must not: on a bad network the
      // user would be signed out for nothing.
      if (isAuthenticationError(err) || isNotFoundError(err)) {
        await signOut({ callbackUrl: '/login' }).catch((signOutError) =>
          console.error('Sign out failed:', signOutError)
        )
      }
    } finally {
      setIsLoading(false)
    }
  }, [])

  /**
   * Fetch user-specific data (groups and bets).
   *
   * `silent` refreshes in the background: the global loading state is not
   * touched, because this provider renders a full-screen loader while
   * loading, which would UNMOUNT the current page (the betting page lost its
   * scroll position and refetched the team list on every save).
   */
  const fetchUserData = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!user) return

      try {
        if (!silent) setIsLoading(true)

        const [groups, bets] = await Promise.all([
          getBetGroupsByUserId(),
          getBetByUserId(),
        ])

        setUserGroups(groups)
        setUserBets(bets)
      } catch (err) {
        if (silent) {
          // The action itself succeeded; only the background refresh failed.
          console.error('[AuthContext]', ERROR_MESSAGES.FETCH_USER_DATA, err)
        } else {
          handleError(err, ERROR_MESSAGES.FETCH_USER_DATA)
        }
      } finally {
        if (!silent) setIsLoading(false)
      }
    },
    [user]
  )

  // ============================================================================
  // USER ACTIONS
  // ============================================================================

  /**
   * Update user profile name
   */
  const updateProfile = useCallback(
    async (name: string): Promise<boolean> => {
      const trimmedName = name.trim()

      if (!trimmedName) {
        showToast({
          type: 'error',
          message: ERROR_MESSAGES.EMPTY_NAME,
        })
        return false
      }

      try {
        setIsSaving(true)

        const updatedUserInfo = await updateUserInfo(trimmedName)
        setUser(updatedUserInfo)

        await refreshSession({
          name: updatedUserInfo.name,
        })

        showToast({
          type: 'success',
          message: SUCCESS_MESSAGES.UPDATE_USER,
        })

        return true
      } catch (err) {
        handleError(err, ERROR_MESSAGES.UPDATE_USER)
        return false
      } finally {
        setIsSaving(false)
      }
    },
    [refreshSession, showToast]
  )

  // ============================================================================
  // GROUP ACTIONS
  // ============================================================================

  /**
   * Create a new bet group
   */
  const createNewGroup = useCallback(
    async (params: CreateGroupParams): Promise<UserBetGroup | null> => {
      try {
        setIsSaving(true)

        const {
          name,
          challenge,
          isPrivate,
          deadlineAt,
          allowPublicViewing,
          rules,
          ...special
        } = params

        const newGroup = await createNewBetGroup(
          name,
          challenge,
          isPrivate,
          deadlineAt,
          allowPublicViewing,
          rules,
          special
        )

        setUserGroups((prev) => [...prev, newGroup])

        showToast({
          type: 'success',
          message: SUCCESS_MESSAGES.CREATE_GROUP,
        })

        return newGroup
      } catch (err) {
        handleError(err, ERROR_MESSAGES.CREATE_GROUP)
        return null
      } finally {
        setIsSaving(false)
      }
    },
    [userBets, showToast]
  )

  /**
   * Update existing group information
   */
  const updateGroupInfo = useCallback(
    async (params: UpdateGroupParams): Promise<UserBetGroup | null> => {
      try {
        setIsSaving(true)

        const {
          groupId,
          name,
          challenge,
          deadlineAt,
          isPrivate,
          allowPublicViewing,
          ...special
        } = params

        const updatedGroup = await updateBetGroup(
          groupId,
          name,
          challenge,
          deadlineAt,
          isPrivate,
          allowPublicViewing,
          special
        )

        setUserGroups((prev) =>
          prev.map((group) =>
            group.groupId === groupId ? updatedGroup : group
          )
        )

        showToast({
          type: 'success',
          message: SUCCESS_MESSAGES.UPDATE_GROUP,
        })

        return updatedGroup
      } catch (err) {
        handleError(err, ERROR_MESSAGES.UPDATE_GROUP)
        return null
      } finally {
        setIsSaving(false)
      }
    },
    [showToast]
  )

  /**
   * Delete a bet group (owner) or leave it (anyone else)
   */
  const removeGroupLocally = (groupId: string) =>
    setUserGroups((prev) => prev.filter((group) => group.groupId !== groupId))

  const deleteGroup = useCallback(
    async (groupId: string, confirmName: string): Promise<boolean> => {
      try {
        setIsSaving(true)
        await deleteBetGroup(groupId, confirmName)
        removeGroupLocally(groupId)
        showToast({ type: 'success', message: SUCCESS_MESSAGES.DELETE_GROUP })
        return true
      } catch (err) {
        handleError(err, ERROR_MESSAGES.DELETE_GROUP)
        return false
      } finally {
        setIsSaving(false)
      }
    },
    [showToast]
  )

  const leaveGroup = useCallback(
    async (groupId: string): Promise<boolean> => {
      try {
        setIsSaving(true)
        await leaveBetGroup(groupId)
        removeGroupLocally(groupId)
        showToast({ type: 'success', message: SUCCESS_MESSAGES.LEAVE_GROUP })
        return true
      } catch (err) {
        handleError(err, ERROR_MESSAGES.LEAVE_GROUP)
        return false
      } finally {
        setIsSaving(false)
      }
    },
    [showToast]
  )

  /**
   * Join an existing bet group
   */
  const joinGroup = useCallback(
    async (groupId: string): Promise<boolean> => {
      try {
        setIsSaving(true)

        const newGroup = await joinBetGroup(groupId)

        setUserGroups((prev) => [...prev, newGroup])

        showToast({
          type: 'success',
          message: SUCCESS_MESSAGES.JOIN_GROUP,
        })

        return true
      } catch (err) {
        handleError(err, ERROR_MESSAGES.JOIN_GROUP)
        return false
      } finally {
        setIsSaving(false)
      }
    },
    [showToast]
  )

  /**
   * Close the group's bets for the active season now.
   * Does not toggle the global loading state, so the admin panel stays
   * mounted while the request runs.
   */
  const closeGroupBets = useCallback(
    async (groupId: string): Promise<UserBetGroup | null> => {
      try {
        const updatedGroup = await closeGroupBetsRequest(groupId)

        setUserGroups((prev) =>
          prev.map((group) =>
            group.groupId === groupId ? { ...group, ...updatedGroup } : group
          )
        )

        showToast({
          type: 'success',
          message: SUCCESS_MESSAGES.CLOSE_BETS,
        })

        return updatedGroup
      } catch (err) {
        handleError(err, ERROR_MESSAGES.CLOSE_BETS)
        return null
      }
    },
    [showToast]
  )

  /**
   * Finalize the group's active season (freeze its final ranking).
   * Keeps the admin panel mounted (no global loading state).
   */
  const finalizeGroupSeason = useCallback(
    async (
      groupId: string,
      force = false
    ): Promise<FinalizeGroupSeasonResponse | null> => {
      try {
        const result = await finalizeGroupSeasonRequest(groupId, force)

        if (result.ok) {
          setUserGroups((prev) =>
            prev.map((group) =>
              group.groupId === groupId
                ? {
                    ...group,
                    deadlineAt: new Date(result.deadlineAt),
                    seasonClosedAt: result.closedAt,
                  }
                : group
            )
          )

          showToast({
            type: 'success',
            message: `Bolão ${result.year} finalizado. Ranking final salvo com ${result.participants} participante(s).`,
          })
        } else if (result.code !== 'TABLE_INCOMPLETE') {
          // TABLE_INCOMPLETE is handled by the caller (asks to force).
          showToast({ type: 'error', message: result.error })
        }

        return result
      } catch (err) {
        handleError(err, ERROR_MESSAGES.FINALIZE_SEASON)
        return null
      }
    },
    [showToast]
  )

  // ============================================================================
  // REQUEST MANAGEMENT
  // ============================================================================

  /**
   * Get current join requests for a group
   */
  const getCurrentRequests = useCallback(
    async (groupId: string): Promise<CurrentRequestBetGroup[]> => {
      try {
        return await getCurrentRequestByBetGroup(groupId)
      } catch (err) {
        handleError(err, ERROR_MESSAGES.FETCH_REQUESTS)
        return []
      }
    },
    []
  )

  /**
   * Handle a group join request (approve/reject)
   */
  const handleCurrentRequest = useCallback(
    async (
      userId: string,
      groupId: string,
      statusId: string
    ): Promise<CurrentRequestBetGroup | null> => {
      try {
        const updatedInfo = await updateUserBetGroup(userId, groupId, statusId)

        // On approval the server moves the APPROVED member's default bet
        // into the group (it used to move the admin's own bet from here).

        showToast({
          type: 'success',
          message: SUCCESS_MESSAGES.HANDLE_REQUEST,
        })

        return updatedInfo
      } catch (err) {
        handleError(err, ERROR_MESSAGES.HANDLE_REQUEST)
        return null
      }
    },
    [userBets, showToast]
  )

  /**
   * Promote a member to admin or demote an admin (group owner only)
   */
  const setGroupAdmin = useCallback(
    async (
      groupId: string,
      userId: string,
      isAdmin: boolean
    ): Promise<CurrentRequestBetGroup | null> => {
      try {
        const member = await setGroupAdminRequest(groupId, userId, isAdmin)

        showToast({
          type: 'success',
          message: isAdmin
            ? SUCCESS_MESSAGES.ADD_ADMIN
            : SUCCESS_MESSAGES.REMOVE_ADMIN,
        })

        return member
      } catch (err) {
        handleError(err, ERROR_MESSAGES.SET_ADMIN)
        return null
      }
    },
    [showToast]
  )

  // ============================================================================
  // BET ACTIONS
  // ============================================================================

  /**
   * Save user bet predictions.
   *
   * No global loading state here: the betting page shows its own "Salvando…"
   * state, and the full-screen loader would unmount it mid-save.
   */
  const saveMyBet = useCallback(
    async (predictions: string[], groupId: string | null): Promise<boolean> => {
      try {
        const savedUserBet = await saveUserBet(predictions, groupId)

        if (savedUserBet) {
          await fetchUserData({ silent: true })

          showToast({
            type: 'success',
            message: SUCCESS_MESSAGES.SAVE_BET,
          })
          return true
        }
        showToast({
          type: 'error',
          message: ERROR_MESSAGES.SAVE_BET,
        })

        return false
      } catch (err) {
        handleError(err, ERROR_MESSAGES.SAVE_BET)
        return false
      }
    },
    [showToast, fetchUserData]
  )

  // ============================================================================
  // HELPER FUNCTIONS
  // ============================================================================

  /**
   * Centralized error handling
   */
  const handleError = (err: unknown, defaultMessage: string): void => {
    const errorMessage = err instanceof Error ? err.message : defaultMessage

    showToast({
      type: 'error',
      message: errorMessage,
    })

    // Log for debugging
    console.error('[AuthContext]', defaultMessage, err)
  }

  // ============================================================================
  // CONTEXT VALUE
  // ============================================================================

  const contextValue = useMemo<AuthContextType>(
    () => ({
      user,
      userGroups,
      userBets,
      isLoading,
      isSaving,
      updateProfile,
      createNewGroup,
      updateGroupInfo,
      deleteGroup,
      leaveGroup,
      joinGroup,
      closeGroupBets,
      finalizeGroupSeason,
      getCurrentRequests,
      handleCurrentRequest,
      setGroupAdmin,
      saveMyBet,
    }),
    [
      user,
      userGroups,
      userBets,
      isLoading,
      isSaving,
      updateProfile,
      createNewGroup,
      updateGroupInfo,
      deleteGroup,
      leaveGroup,
      joinGroup,
      closeGroupBets,
      finalizeGroupSeason,
      getCurrentRequests,
      handleCurrentRequest,
      setGroupAdmin,
      saveMyBet,
    ]
  )

  if (isLoading) return <LoadingState message="Carregando..." />

  return (
    <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
  )
}

// ============================================================================
// HOOK
// ============================================================================

/**
 * Hook to access authentication context
 * @throws {Error} If used outside of AuthProvider
 */
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }

  return context
}
