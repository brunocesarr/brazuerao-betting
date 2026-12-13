'use client'

import { Button } from '@/components/shared/Button'
import { DefaultValues, RequestStatusEnum } from '@/constants/constants'
import { useAuth } from '@/lib/contexts/AuthContext'
import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { CurrentRequestBetGroup, UserBetGroup } from '@/types/domain'
import { useCallback, useEffect, useState } from 'react'
import CreateGroupModal from './CreateGroupModal'

// ============================================================================
// TYPES
// ============================================================================

interface MyGroupRequestTableProps {
  userBetGroup: UserBetGroup
  onUpdateGroupInfo: (
    group: Omit<
      UserBetGroup,
      'groupId' | 'userId' | 'roleGroupId' | 'requestStatusId'
    >,
    rules: string[]
  ) => void
  /** Receives the updated group after its bets are closed or finalized. */
  onGroupChange?: (group: UserBetGroup) => void
}

interface StatusInfo {
  label: string
  className: string
}

type MemberActionType = 'approve' | 'reject' | 'remove' | 'toggle-admin'

/** Action currently running, and on which member. */
interface PendingAction {
  userId: string
  type: MemberActionType
}

// ============================================================================
// CONSTANTS
// ============================================================================

const STATUS_MAP: Record<RequestStatusEnum, StatusInfo> = {
  [RequestStatusEnum.approved]: {
    label: 'Aprovado',
    className: 'bg-green-100 text-green-800',
  },
  [RequestStatusEnum.rejected]: {
    label: 'Rejeitado',
    className: 'bg-red-100 text-red-800',
  },
  [RequestStatusEnum.pending]: {
    label: 'Pendente',
    className: 'bg-yellow-100 text-yellow-800',
  },
}

const MANAGER_ROLES = ['ADMIN', 'ROOT']

const DATE_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
}

function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      className={`${className} animate-spin`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  )
}

/** Spinner + progress label, shown inside the button being processed. */
function InProgress({ label }: { label: string }) {
  return (
    <span className="flex items-center gap-1" role="status" aria-live="polite">
      <Spinner />
      {label}
    </span>
  )
}

function LockIcon() {
  return (
    <svg
      className="mr-1 h-4 w-4"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
      />
    </svg>
  )
}

// ============================================================================
// COMPONENT
// ============================================================================

export default function MyGroupRequestTable({
  userBetGroup,
  onUpdateGroupInfo,
  onGroupChange,
}: MyGroupRequestTableProps) {
  const { confirm } = useConfirmDialog()
  const {
    getCurrentRequests,
    handleCurrentRequest,
    closeGroupBets,
    finalizeGroupSeason,
    setGroupAdmin,
  } = useAuth()
  const { year: seasonYear, season } = useSeason()

  const [requests, setRequests] = useState<CurrentRequestBetGroup[]>([])
  /** First load only; later refreshes keep the table on screen. */
  const [isLoading, setIsLoading] = useState(true)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [isClosingBets, setIsClosingBets] = useState(false)
  const [isFinalizing, setIsFinalizing] = useState(false)
  const [isOpenEditModal, setIsOpenEditModal] = useState(false)

  const viewerId = userBetGroup.userId
  const viewerIsOwner = userBetGroup.isOwner ?? false

  // ============================================================================
  // DATA
  // ============================================================================

  /**
   * Fetch current requests for the group. `silent` refreshes the list
   * without swapping the table for the loading screen.
   */
  const fetchCurrentRequests = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!userBetGroup?.groupId) return

      try {
        if (!silent) setIsLoading(true)
        const fetchedRequests = await getCurrentRequests(userBetGroup.groupId)
        // Never let a failed/odd response put `undefined` in state.
        setRequests(Array.isArray(fetchedRequests) ? fetchedRequests : [])
      } catch (error) {
        console.error('Failed to fetch requests:', error)
        if (!silent) setRequests([])
      } finally {
        if (!silent) setIsLoading(false)
      }
    },
    [userBetGroup?.groupId, getCurrentRequests]
  )

  /**
   * Runs a membership change showing progress on the clicked button, then
   * refreshes the list in place. The state update happens immediately
   * (not inside a transition), so the spinner renders right away.
   */
  const runMemberAction = async (
    request: CurrentRequestBetGroup,
    type: MemberActionType,
    action: () => Promise<unknown>
  ) => {
    setPendingAction({ userId: request.userId, type })
    try {
      await action()
      await fetchCurrentRequests({ silent: true })
    } finally {
      setPendingAction(null)
    }
  }

  const getRejectedStatusId = () =>
    DefaultValues.requestStatus.find(
      (status) => status.status === RequestStatusEnum.rejected
    )?.id

  // ============================================================================
  // HANDLERS
  // ============================================================================

  /**
   * Handle approve request
   */
  const handleApprove = async (request: CurrentRequestBetGroup) => {
    const approved = await confirm({
      title: 'Aprovar Solicitação',
      message: `Tem certeza que deseja aprovar a solicitação de ${request.username}?`,
      confirmText: 'Aprovar',
      cancelText: 'Cancelar',
      variant: 'info',
    })

    if (!approved) return

    const approvedStatusId = DefaultValues.approvedRequestStatus?.id
    if (!approvedStatusId) {
      console.error('Approved status ID not found')
      return
    }

    await runMemberAction(request, 'approve', () =>
      handleCurrentRequest(request.userId, request.groupId, approvedStatusId)
    )
  }

  /**
   * Handle reject request
   */
  const handleReject = async (request: CurrentRequestBetGroup) => {
    const rejected = await confirm({
      title: 'Rejeitar Solicitação',
      message: `Tem certeza que deseja rejeitar a solicitação de ${request.username}?`,
      confirmText: 'Rejeitar',
      cancelText: 'Cancelar',
      variant: 'danger',
    })

    if (!rejected) return

    const rejectStatusId = getRejectedStatusId()
    if (!rejectStatusId) {
      console.error('Reject status ID not found')
      return
    }

    await runMemberAction(request, 'reject', () =>
      handleCurrentRequest(request.userId, request.groupId, rejectStatusId)
    )
  }

  /**
   * Handle remove participant
   */
  const handleRemove = async (request: CurrentRequestBetGroup) => {
    const removed = await confirm({
      title: 'Remover Participante',
      message: `Tem certeza que deseja remover o participante ${request.username}?`,
      confirmText: 'Confirmar',
      cancelText: 'Cancelar',
      variant: 'danger',
    })

    if (!removed) return

    const rejectStatusId = getRejectedStatusId()
    if (!rejectStatusId) {
      console.error('Reject status ID not found')
      return
    }

    await runMemberAction(request, 'remove', () =>
      handleCurrentRequest(request.userId, request.groupId, rejectStatusId)
    )
  }

  /**
   * Promote a member to admin or demote an admin (owner only)
   */
  const handleToggleAdmin = async (request: CurrentRequestBetGroup) => {
    const makeAdmin = !isManager(request)

    const confirmed = await confirm({
      title: makeAdmin ? 'Tornar Administrador' : 'Remover Administrador',
      message: makeAdmin
        ? `${request.username} poderá aprovar e remover participantes, editar o grupo, encerrar as apostas e finalizar o bolão. Deseja continuar?`
        : `${request.username} deixará de administrar o grupo. Deseja continuar?`,
      confirmText: 'Confirmar',
      cancelText: 'Cancelar',
      variant: makeAdmin ? 'info' : 'danger',
    })

    if (!confirmed) return

    await runMemberAction(request, 'toggle-admin', () =>
      setGroupAdmin(request.groupId, request.userId, makeAdmin)
    )
  }

  /**
   * Close the group's bets for the active season now
   */
  const handleCloseBets = async () => {
    const confirmed = await confirm({
      title: 'Encerrar Apostas',
      message: `Encerrar agora as apostas da temporada ${seasonYear} no grupo ${userBetGroup.name}? Ninguém mais poderá criar ou alterar apostas. Para reabrir, edite o prazo do grupo.`,
      confirmText: 'Encerrar',
      cancelText: 'Cancelar',
      variant: 'danger',
    })

    if (!confirmed) return

    setIsClosingBets(true)
    try {
      const updatedGroup = await closeGroupBets(userBetGroup.groupId)
      if (updatedGroup) {
        onGroupChange?.({ ...userBetGroup, ...updatedGroup })
      }
    } finally {
      setIsClosingBets(false)
    }
  }

  /**
   * Finalize the group's season: freeze the current ranking as the final
   * ranking of the year. Asks again when the league is not over yet.
   */
  const handleFinalizeSeason = async () => {
    const confirmed = await confirm({
      title: `Finalizar bolão ${seasonYear}`,
      message: `O ranking atual do grupo ${userBetGroup.name} será salvo como o ranking final de ${seasonYear} e não poderá mais ser alterado. As apostas do grupo também serão encerradas. Deseja continuar?`,
      confirmText: 'Finalizar',
      cancelText: 'Cancelar',
      variant: 'danger',
    })

    if (!confirmed) return

    setIsFinalizing(true)
    try {
      let result = await finalizeGroupSeason(userBetGroup.groupId)

      if (result && !result.ok && result.code === 'TABLE_INCOMPLETE') {
        setIsFinalizing(false)
        const forceIt = await confirm({
          title: 'Brasileirão ainda em andamento',
          message: `${result.error} Se finalizar agora, o ranking final do grupo será calculado com a tabela atual e não mudará com os próximos jogos. Finalizar mesmo assim?`,
          confirmText: 'Finalizar mesmo assim',
          cancelText: 'Cancelar',
          variant: 'danger',
        })
        if (!forceIt) return

        setIsFinalizing(true)
        result = await finalizeGroupSeason(userBetGroup.groupId, true)
      }

      if (result?.ok) {
        onGroupChange?.({
          ...userBetGroup,
          deadlineAt: new Date(result.deadlineAt),
          seasonClosedAt: result.closedAt,
        })
      }
    } finally {
      setIsFinalizing(false)
    }
  }

  // ============================================================================
  // UTILITY FUNCTIONS
  // ============================================================================

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(new Date(date))
  }

  const isRequestApproved = (request: CurrentRequestBetGroup) => {
    return request.requestStatusId === DefaultValues.approvedRequestStatus?.id
  }

  const isRequestPending = (request: CurrentRequestBetGroup) => {
    return request.requestStatusId === DefaultValues.pendingRequestStatus?.id
  }

  const isManager = (request: CurrentRequestBetGroup) =>
    MANAGER_ROLES.includes((request.role ?? '').toUpperCase())

  const isViewer = (request: CurrentRequestBetGroup) =>
    request.userId === viewerId

  /** True while `type` runs on this member. */
  const isRunning = (request: CurrentRequestBetGroup, type: MemberActionType) =>
    pendingAction?.userId === request.userId && pendingAction.type === type

  /** True while any action runs on this member (row feedback). */
  const isRowBusy = (request: CurrentRequestBetGroup) =>
    pendingAction?.userId === request.userId

  /** Admins remove regular members; the owner can also remove admins. */
  const canRemove = (request: CurrentRequestBetGroup) =>
    isRequestApproved(request) &&
    !isViewer(request) &&
    !request.isCreator &&
    (viewerIsOwner || !isManager(request))

  /** Only the owner promotes/demotes, never the creator or ROOT. */
  const canToggleAdmin = (request: CurrentRequestBetGroup) =>
    viewerIsOwner &&
    isRequestApproved(request) &&
    !isViewer(request) &&
    !request.isCreator &&
    (request.role ?? '').toUpperCase() !== 'ROOT'

  const getStatusBadge = (request: CurrentRequestBetGroup) => {
    if (isViewer(request)) {
      return <span className="text-sm text-gray-400">—</span>
    }

    const statusInfo = STATUS_MAP[
      request.requestStatusDescription as RequestStatusEnum
    ] || {
      label: request.requestStatusDescription,
      className: 'bg-gray-100 text-gray-800',
    }

    return (
      <span
        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusInfo.className}`}
      >
        {statusInfo.label?.toUpperCase()}
      </span>
    )
  }

  const getRoleBadge = (request: CurrentRequestBetGroup) => {
    if (request.isCreator) {
      return (
        <span className="rounded bg-primary-600 px-2 py-0.5 text-xs font-medium text-white">
          Criador
        </span>
      )
    }
    if (isManager(request) && isRequestApproved(request)) {
      return (
        <span className="rounded bg-primary-300 px-2 py-0.5 text-xs font-medium text-white">
          Admin
        </span>
      )
    }
    return null
  }

  // ============================================================================
  // EFFECTS
  // ============================================================================

  /**
   * Fetch requests when group changes
   */
  useEffect(() => {
    if (userBetGroup?.groupId) {
      fetchCurrentRequests()
    }
  }, [userBetGroup?.groupId, fetchCurrentRequests])

  // ============================================================================
  // COMPUTED VALUES
  // ============================================================================

  const pendingRequests = requests.filter(isRequestPending)
  const deadline = new Date(userBetGroup.deadlineAt)
  const isDeadlinePassed = deadline.getTime() <= Date.now()
  const seasonClosedAt = userBetGroup.seasonClosedAt
    ? new Date(userBetGroup.seasonClosedAt)
    : null
  // The server only acts while the active season is OPEN or LOCKED.
  const isSeasonActive =
    season?.status === 'OPEN' || season?.status === 'LOCKED'
  const isFinalized = seasonClosedAt !== null || season?.status === 'FINISHED'
  const canFinalize = isSeasonActive && !isFinalized
  const canCloseBets = isSeasonActive && !isFinalized && !isDeadlinePassed
  const isBusy = pendingAction !== null || isClosingBets || isFinalizing

  const betsStatusMessage = () => {
    if (seasonClosedAt) {
      return `Bolão ${seasonYear} finalizado em ${seasonClosedAt.toLocaleDateString('pt-BR', DATE_TIME_FORMAT)}.`
    }
    if (season?.status === 'FINISHED') {
      return `A temporada ${seasonYear} foi encerrada.`
    }
    if (season?.status === 'UPCOMING') {
      return `As apostas da temporada ${seasonYear} ainda não foram abertas.`
    }
    if (isDeadlinePassed) {
      return `Apostas da temporada ${seasonYear} encerradas em ${deadline.toLocaleDateString('pt-BR', DATE_TIME_FORMAT)}.`
    }
    return `Aceitando apostas da temporada ${seasonYear} até ${deadline.toLocaleDateString('pt-BR', DATE_TIME_FORMAT)}.`
  }

  // ============================================================================
  // RENDER - HEADER (always visible, also when there are no requests)
  // ============================================================================

  const renderHeader = () => (
    <div>
      <div className="flex flex-col justify-between gap-2 md:flex-row">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            Grupo: {userBetGroup.name.toUpperCase()}
          </h2>
          <p className="text-xs font-thin text-gray-900">
            {betsStatusMessage()}
          </p>
        </div>
        <div className="flex flex-col gap-2 md:flex-row md:items-start">
          <Button
            className="text-xs font-medium"
            type="button"
            variant="primary"
            onClick={handleFinalizeSeason}
            disabled={!canFinalize || isBusy}
            title={
              canFinalize
                ? `Salvar o ranking atual como ranking final de ${seasonYear}`
                : `O bolão ${seasonYear} já foi finalizado`
            }
          >
            {isFinalizing ? (
              <InProgress label="Finalizando..." />
            ) : isFinalized ? (
              `🏆 Bolão ${seasonYear} finalizado`
            ) : (
              `🏆 Finalizar bolão ${seasonYear}`
            )}
          </Button>
          <Button
            className="text-xs font-medium"
            type="button"
            variant="danger"
            onClick={handleCloseBets}
            disabled={!canCloseBets || isBusy}
            title={
              canCloseBets
                ? `Encerrar agora as apostas da temporada ${seasonYear}`
                : 'As apostas deste grupo já estão encerradas'
            }
          >
            {isClosingBets ? (
              <InProgress label="Encerrando..." />
            ) : canCloseBets ? (
              'Encerrar apostas'
            ) : (
              <>
                <LockIcon />
                Apostas encerradas
              </>
            )}
          </Button>
          <Button
            className="text-xs font-medium"
            type="button"
            variant="primary"
            onClick={() => setIsOpenEditModal(true)}
            disabled={isBusy}
          >
            Editar
          </Button>
        </div>
      </div>

      {seasonClosedAt && (
        <div className="mt-3 rounded-md bg-green-50 p-3 text-sm text-green-800">
          🏆 O ranking final de {seasonYear} deste grupo está salvo e pode ser
          consultado no ranking e no histórico do grupo, selecionando a
          temporada {seasonYear}.
        </div>
      )}

      <p className="mt-2 text-sm font-thin text-gray-600">
        Aceite ou rejeite participantes para o seu grupo. Você pode também
        remover, caso precise.
        {viewerIsOwner &&
          ' Como criador, você também pode promover participantes a administradores.'}
      </p>
      {pendingRequests.length > 0 && (
        <p className="mt-2 text-sm text-yellow-600">
          {pendingRequests.length} solicitação(ões) pendente(s)
        </p>
      )}
    </div>
  )

  const editModal = (
    <CreateGroupModal
      rules={[]}
      isOpen={isOpenEditModal}
      mode="edit"
      onClose={() => setIsOpenEditModal(false)}
      existingGroup={userBetGroup}
      onSubmit={onUpdateGroupInfo}
    />
  )

  // ============================================================================
  // RENDER - LOADING STATE
  // ============================================================================

  if (isLoading) {
    return (
      <div className="rounded-lg bg-white p-8 shadow">
        <div className="flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <Spinner className="h-10 w-10 text-primary-600" />
            <p className="text-sm text-gray-600">Carregando solicitações...</p>
          </div>
        </div>
      </div>
    )
  }

  // ============================================================================
  // RENDER - EMPTY STATE
  // ============================================================================

  if (requests.length === 0) {
    return (
      <div className="space-y-6">
        {editModal}
        {renderHeader()}

        <div className="rounded-lg bg-white p-8 text-center shadow">
          <svg
            className="mx-auto h-12 w-12 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
            />
          </svg>
          <h3 className="mt-2 text-sm font-semibold text-gray-900">
            Nenhuma Solicitação
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            Não há solicitações de entrada no grupo.
          </p>
        </div>
      </div>
    )
  }

  // ============================================================================
  // RENDER - TABLE
  // ============================================================================

  return (
    <div className="space-y-6">
      {editModal}
      {renderHeader()}

      {/* Table */}
      <div className="overflow-hidden rounded-lg bg-white shadow">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Usuário
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Email
                </th>
                <th className="hidden px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 sm:table-cell">
                  Data da Solicitação
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Status
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {[...requests]
                .sort((a, b) =>
                  (a.username || '').localeCompare(b.username || '')
                )
                .map((request) => (
                  <tr
                    key={`${request.userId}-${request.groupId}`}
                    aria-busy={isRowBusy(request)}
                    className={`transition-colors hover:bg-gray-50 ${
                      isRowBusy(request) ? 'bg-gray-50 opacity-70' : ''
                    }`}
                  >
                    {/* User Info */}
                    <td className="whitespace-nowrap px-6 py-4">
                      <div className="flex items-center">
                        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-gray-200">
                          <span className="text-sm font-medium text-gray-600">
                            {request.username?.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div className="ml-4">
                          <div className="flex items-center gap-2">
                            <div className="text-sm font-medium text-gray-900">
                              {request.username}
                              {isViewer(request) && (
                                <span className="ml-1 text-xs text-gray-400">
                                  (você)
                                </span>
                              )}
                            </div>
                            {getRoleBadge(request)}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Email */}
                    <td className="whitespace-nowrap px-6 py-4">
                      <div className="text-sm text-gray-900">
                        {request.email}
                      </div>
                    </td>

                    {/* Date */}
                    <td className="hidden whitespace-nowrap px-6 py-4 sm:table-cell">
                      {isRequestApproved(request) ? (
                        <span className="text-sm text-gray-400">—</span>
                      ) : (
                        <div className="text-sm text-gray-900">
                          {formatDate(request.createdAt)}
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="whitespace-nowrap px-6 py-4">
                      {getStatusBadge(request)}
                    </td>

                    {/* Actions */}
                    <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-medium">
                      {isRequestPending(request) ? (
                        <div className="flex justify-end gap-2">
                          <Button
                            className="text-xs font-medium"
                            type="button"
                            variant="primary"
                            onClick={() => handleApprove(request)}
                            disabled={isBusy}
                          >
                            {isRunning(request, 'approve') ? (
                              <InProgress label="Aprovando..." />
                            ) : (
                              <>
                                <svg
                                  className="mr-1 h-4 w-4"
                                  fill="none"
                                  stroke="currentColor"
                                  viewBox="0 0 24 24"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M5 13l4 4L19 7"
                                  />
                                </svg>
                                Aprovar
                              </>
                            )}
                          </Button>
                          <Button
                            className="text-xs font-medium"
                            type="button"
                            variant="danger"
                            onClick={() => handleReject(request)}
                            disabled={isBusy}
                          >
                            {isRunning(request, 'reject') ? (
                              <InProgress label="Rejeitando..." />
                            ) : (
                              <>
                                <svg
                                  className="mr-1 h-4 w-4"
                                  fill="none"
                                  stroke="currentColor"
                                  viewBox="0 0 24 24"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M6 18L18 6M6 6l12 12"
                                  />
                                </svg>
                                Rejeitar
                              </>
                            )}
                          </Button>
                        </div>
                      ) : canToggleAdmin(request) || canRemove(request) ? (
                        <div className="flex justify-end gap-2">
                          {canToggleAdmin(request) && (
                            <Button
                              className="text-xs font-medium"
                              type="button"
                              variant="primary"
                              onClick={() => handleToggleAdmin(request)}
                              disabled={isBusy}
                            >
                              {isRunning(request, 'toggle-admin') ? (
                                <InProgress
                                  label={
                                    isManager(request)
                                      ? 'Removendo admin...'
                                      : 'Promovendo...'
                                  }
                                />
                              ) : isManager(request) ? (
                                'Remover admin'
                              ) : (
                                'Tornar admin'
                              )}
                            </Button>
                          )}
                          {canRemove(request) && (
                            <Button
                              className="text-xs font-medium"
                              type="button"
                              variant="danger"
                              onClick={() => handleRemove(request)}
                              disabled={isBusy}
                            >
                              {isRunning(request, 'remove') ? (
                                <InProgress label="Removendo..." />
                              ) : (
                                <>
                                  <svg
                                    className="mr-1 h-4 w-4"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                    />
                                  </svg>
                                  Remover
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
