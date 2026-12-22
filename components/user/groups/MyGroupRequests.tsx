'use client'

import {
  getGroupSeasonStatus,
  STATUS_TONE_CLASSES,
} from '@/components/user/groups/group-status'
import GroupAdminLog from '@/components/user/groups/GroupAdminLog'
import GroupRulesPreview from '@/components/user/groups/GroupRulesPreview'
import { DefaultValues, RequestStatusEnum } from '@/constants/constants'
import { useAuth } from '@/lib/contexts/AuthContext'
import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { useToast } from '@/lib/contexts/ToastContext'
import { cn } from '@/lib/utils'
import { unblockGroupMember } from '@/services/user.service'
import { type CurrentRequestBetGroup, type UserBetGroup } from '@/types/domain'
import {
  Check,
  Crown,
  Loader2,
  Lock,
  Pencil,
  ShieldCheck,
  ShieldMinus,
  ShieldPlus,
  Trash2,
  Trophy,
  Unlock,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react'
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
  ) => Promise<boolean> | boolean
  /** Receives the updated group after its bets are closed or finalized. */
  onGroupChange?: (group: UserBetGroup) => void
  /** Closes the management panel. */
  onClose?: () => void
}

type MemberActionType =
  'approve' | 'reject' | 'remove' | 'toggle-admin' | 'unblock'

/** Action currently running, and on which member. */
interface PendingAction {
  userId: string
  type: MemberActionType
}

// ============================================================================
// CONSTANTS
// ============================================================================

const STATUS_MAP: Record<
  RequestStatusEnum,
  { label: string; className: string }
> = {
  [RequestStatusEnum.approved]: {
    label: 'Aprovado',
    className: 'border-primary-400/30 bg-primary-400/10 text-primary-100',
  },
  [RequestStatusEnum.rejected]: {
    label: 'Rejeitado',
    className: 'border-red-400/30 bg-red-500/10 text-red-200',
  },
  [RequestStatusEnum.pending]: {
    label: 'Pendente',
    className: 'border-yellow-300/40 bg-yellow-300/10 text-yellow-100',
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

const btnBase =
  'inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40'
const btnPrimary = `${btnBase} bg-primary-600 text-white hover:bg-primary-700`
const btnDanger = `${btnBase} border border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20`
const btnGhost = `${btnBase} border border-white/10 bg-white/5 text-gray-200 hover:bg-white/10`

/** Spinner + progress label, shown inside the button being processed. */
function InProgress({ label }: { label: string }) {
  return (
    <span
      className="flex items-center gap-1.5"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      {label}
    </span>
  )
}

// ============================================================================
// COMPONENT
// ============================================================================

export default function MyGroupRequestTable({
  userBetGroup,
  onUpdateGroupInfo,
  onGroupChange,
  onClose,
}: MyGroupRequestTableProps) {
  const { confirm } = useConfirmDialog()
  const { showToast } = useToast()
  const {
    getCurrentRequests,
    handleCurrentRequest,
    closeGroupBets,
    finalizeGroupSeason,
    setGroupAdmin,
  } = useAuth()
  const { year: seasonYear, season } = useSeason()

  const [requests, setRequests] = useState<CurrentRequestBetGroup[]>([])
  /** First load only; later refreshes keep the list on screen. */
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

  const handleReject = async (request: CurrentRequestBetGroup) => {
    const rejected = await confirm({
      title: 'Rejeitar Solicitação',
      message: `Tem certeza que deseja rejeitar a solicitação de ${request.username}? Ele ficará bloqueado e não poderá pedir de novo nem usar o link de convite (você pode desbloquear depois).`,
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

  const handleRemove = async (request: CurrentRequestBetGroup) => {
    const removed = await confirm({
      title: 'Remover Participante',
      message: `Tem certeza que deseja remover o participante ${request.username}? A aposta dele neste grupo será apagada e ele ficará bloqueado (você pode desbloquear depois).`,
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

  const handleUnblock = async (request: CurrentRequestBetGroup) => {
    const confirmed = await confirm({
      title: 'Desbloquear',
      message: `${request.username} poderá pedir para entrar de novo ou usar o link de convite. Deseja continuar?`,
      confirmText: 'Desbloquear',
      cancelText: 'Cancelar',
      variant: 'info',
    })
    if (!confirmed) return

    await runMemberAction(request, 'unblock', async () => {
      try {
        await unblockGroupMember(request.groupId, request.userId)
        showToast({
          type: 'success',
          message: `${request.username} foi desbloqueado.`,
        })
      } catch (error) {
        showToast({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Não foi possível desbloquear',
        })
      }
    })
  }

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

  const handleCloseBets = async () => {
    const confirmed = await confirm({
      title: 'Encerrar Apostas',
      message: `Encerrar agora as apostas da temporada ${seasonYear} no grupo ${userBetGroup.name}? Ninguém mais poderá criar ou alterar apostas, e as apostas de todos ficam visíveis. Não é possível reabrir depois.`,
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
        // Finalizing before the league ends is the owner's call only.
        if (!viewerIsOwner) {
          showToast({
            type: 'info',
            message: `${result.error} Só o criador do grupo pode finalizar antes do fim do campeonato.`,
          })
          return
        }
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

  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(date))

  const isRequestApproved = (request: CurrentRequestBetGroup) =>
    request.requestStatusId === DefaultValues.approvedRequestStatus?.id

  const isRequestPending = (request: CurrentRequestBetGroup) =>
    request.requestStatusId === DefaultValues.pendingRequestStatus?.id

  const isRequestRejected = (request: CurrentRequestBetGroup) =>
    request.requestStatusDescription === RequestStatusEnum.rejected

  const isManager = (request: CurrentRequestBetGroup) =>
    MANAGER_ROLES.includes((request.role ?? '').toUpperCase())

  const isViewer = (request: CurrentRequestBetGroup) =>
    request.userId === viewerId

  const isRunning = (request: CurrentRequestBetGroup, type: MemberActionType) =>
    pendingAction?.userId === request.userId && pendingAction.type === type

  const isRowBusy = (request: CurrentRequestBetGroup) =>
    pendingAction?.userId === request.userId

  /**
   * Admins remove regular members; the owner can also remove admins. Not
   * after the deadline until the season is finalized: it would drop the
   * member's bet from the ranking (the server refuses it too).
   */
  const canRemove = (request: CurrentRequestBetGroup) =>
    isRequestApproved(request) &&
    !rankingLocked &&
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
    if (isViewer(request)) return null

    const statusInfo = STATUS_MAP[
      request.requestStatusDescription as RequestStatusEnum
    ] || {
      label: request.requestStatusDescription,
      className: 'border-white/15 bg-white/5 text-gray-300',
    }

    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase',
          statusInfo.className
        )}
      >
        {statusInfo.label}
      </span>
    )
  }

  const getRoleBadge = (request: CurrentRequestBetGroup) => {
    if (request.isCreator) {
      return (
        <span className="from-yellow-300 to-yellow-600 text-primary-900 inline-flex items-center gap-1 rounded-full bg-gradient-to-r px-2 py-0.5 text-[10px] font-bold">
          <Crown className="h-3 w-3" />
          Criador
        </span>
      )
    }
    if (isManager(request) && isRequestApproved(request)) {
      return (
        <span className="bg-primary-500/20 text-primary-100 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold">
          <ShieldCheck className="h-3 w-3" />
          Admin
        </span>
      )
    }
    return null
  }

  // ============================================================================
  // EFFECTS
  // ============================================================================

  useEffect(() => {
    if (userBetGroup?.groupId) {
      fetchCurrentRequests()
    }
  }, [userBetGroup?.groupId, fetchCurrentRequests])

  // ============================================================================
  // COMPUTED VALUES
  // ============================================================================

  const byName = (a: CurrentRequestBetGroup, b: CurrentRequestBetGroup) =>
    (a.username || '').localeCompare(b.username || '')
  const pendingRequests = requests.filter(isRequestPending).sort(byName)
  const members = requests
    .filter((r) => !isRequestPending(r) && !isRequestRejected(r))
    .sort(byName)
  const blocked = requests.filter(isRequestRejected).sort(byName)
  const approvedCount = requests.filter(isRequestApproved).length
  const adminCount = requests.filter(
    (r) => isRequestApproved(r) && (isManager(r) || r.isCreator)
  ).length

  const deadline = new Date(userBetGroup.deadlineAt)
  const isDeadlinePassed = deadline.getTime() <= Date.now()
  const seasonClosedAt = userBetGroup.seasonClosedAt
    ? new Date(userBetGroup.seasonClosedAt)
    : null
  // The server only acts while the active season is OPEN or LOCKED.
  const isSeasonActive =
    season?.status === 'OPEN' || season?.status === 'LOCKED'
  const isFinalized = seasonClosedAt !== null || season?.status === 'FINISHED'
  /** Bets revealed and ranking not frozen yet: members cannot be removed. */
  const rankingLocked = isDeadlinePassed && seasonClosedAt === null
  const canFinalize = isSeasonActive && !isFinalized
  const canCloseBets = isSeasonActive && !isFinalized && !isDeadlinePassed
  const isBusy = pendingAction !== null || isClosingBets || isFinalizing

  const status = getGroupSeasonStatus(userBetGroup, season?.status, seasonYear)
  const tone = STATUS_TONE_CLASSES[status.tone]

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
  // RENDER
  // ============================================================================

  const renderMember = (request: CurrentRequestBetGroup) => (
    <li
      key={`${request.userId}-${request.groupId}`}
      aria-busy={isRowBusy(request)}
      className={cn(
        'flex flex-col gap-3 rounded-2xl border border-white/10 bg-black/20 p-3 transition-opacity sm:flex-row sm:items-center sm:justify-between sm:p-4',
        isRowBusy(request) && 'opacity-60'
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="bg-primary-600/30 text-primary-100 grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold uppercase">
          {request.username?.charAt(0)}
        </span>
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <p className="max-w-full min-w-0 truncate text-sm font-semibold text-white">
              {request.username}
              {isViewer(request) && (
                <span className="ml-1 text-xs font-normal text-gray-500">
                  (você)
                </span>
              )}
            </p>
            {getRoleBadge(request)}
            {getStatusBadge(request)}
          </div>
          <p className="truncate text-xs text-gray-400">{request.email}</p>
          {isRequestPending(request) && (
            <p className="text-[11px] text-gray-500">
              Pediu em {formatDate(request.createdAt)}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
        {isRequestPending(request) ? (
          <>
            <button
              type="button"
              className={cn(btnPrimary, 'flex-1 sm:flex-none')}
              onClick={() => handleApprove(request)}
              disabled={isBusy}
            >
              {isRunning(request, 'approve') ? (
                <InProgress label="Aprovando..." />
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  Aprovar
                </>
              )}
            </button>
            <button
              type="button"
              className={cn(btnDanger, 'flex-1 sm:flex-none')}
              onClick={() => handleReject(request)}
              disabled={isBusy}
            >
              {isRunning(request, 'reject') ? (
                <InProgress label="Rejeitando..." />
              ) : (
                <>
                  <X className="h-4 w-4" />
                  Rejeitar
                </>
              )}
            </button>
          </>
        ) : isRequestRejected(request) ? (
          <button
            type="button"
            className={cn(btnGhost, 'flex-1 sm:flex-none')}
            onClick={() => handleUnblock(request)}
            disabled={isBusy}
          >
            {isRunning(request, 'unblock') ? (
              <InProgress label="Desbloqueando..." />
            ) : (
              <>
                <Unlock className="h-4 w-4" />
                Desbloquear
              </>
            )}
          </button>
        ) : (
          <>
            {canToggleAdmin(request) && (
              <button
                type="button"
                className={cn(btnGhost, 'flex-1 sm:flex-none')}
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
                  <>
                    <ShieldMinus className="h-4 w-4" />
                    Remover admin
                  </>
                ) : (
                  <>
                    <ShieldPlus className="h-4 w-4" />
                    Tornar admin
                  </>
                )}
              </button>
            )}
            {canRemove(request) && (
              <button
                type="button"
                className={cn(btnDanger, 'flex-1 sm:flex-none')}
                onClick={() => handleRemove(request)}
                disabled={isBusy}
              >
                {isRunning(request, 'remove') ? (
                  <InProgress label="Removendo..." />
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Remover
                  </>
                )}
              </button>
            )}
          </>
        )}
      </div>
    </li>
  )

  return (
    <div className="space-y-6">
      <CreateGroupModal
        rules={[]}
        isOpen={isOpenEditModal}
        mode="edit"
        onClose={() => setIsOpenEditModal(false)}
        existingGroup={userBetGroup}
        onSubmit={onUpdateGroupInfo}
      />

      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="text-primary-300 text-[11px] font-semibold tracking-[0.2em] uppercase">
            Gerenciar grupo · Temporada {seasonYear}
          </p>
          <h2
            className="mt-1 line-clamp-2 text-xl font-black break-words text-white sm:text-2xl"
            title={userBetGroup.name}
          >
            {userBetGroup.name}
          </h2>
          <span
            className={cn(
              'mt-2 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium',
              tone.chip
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} />
            {status.label}
          </span>
          <p className="mt-2 text-xs text-gray-400">{betsStatusMessage()}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={cn(btnPrimary, 'flex-1 sm:flex-none')}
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
            ) : (
              <>
                <Trophy className="h-4 w-4" />
                {isFinalized
                  ? `Bolão ${seasonYear} finalizado`
                  : `Finalizar bolão ${seasonYear}`}
              </>
            )}
          </button>
          <button
            type="button"
            className={cn(btnDanger, 'flex-1 sm:flex-none')}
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
            ) : (
              <>
                <Lock className="h-4 w-4" />
                {canCloseBets ? 'Encerrar apostas' : 'Apostas encerradas'}
              </>
            )}
          </button>
          <button
            type="button"
            className={cn(btnGhost, 'flex-1 sm:flex-none')}
            onClick={() => setIsOpenEditModal(true)}
            disabled={isBusy}
          >
            <Pencil className="h-4 w-4" />
            Editar
          </button>
          {onClose && (
            <button
              type="button"
              className={btnGhost}
              onClick={onClose}
              aria-label="Fechar painel de gestão"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {seasonClosedAt && (
        <div className="border-primary-400/30 bg-primary-500/10 text-primary-50 flex gap-3 rounded-2xl border p-4 text-sm">
          <Trophy className="text-primary-300 mt-0.5 h-5 w-5 shrink-0" />
          <p>
            O ranking final de {seasonYear} deste grupo está salvo e pode ser
            consultado no ranking e no histórico do grupo, selecionando a
            temporada {seasonYear}.
          </p>
        </div>
      )}

      {/* Stats + rules of the season */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <dl className="grid min-w-0 grid-cols-3 gap-2">
          {[
            { label: 'Membros', value: approvedCount, icon: Users },
            { label: 'Admins', value: adminCount, icon: ShieldCheck },
            {
              label: 'Pedidos',
              value: pendingRequests.length,
              icon: UserPlus,
            },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="min-w-0 rounded-2xl border border-white/10 bg-black/20 p-2.5 sm:p-3"
            >
              <dt className="flex min-w-0 items-center gap-1 text-[10px] tracking-wider text-gray-400 uppercase">
                <Icon className="text-primary-300 h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </dt>
              <dd className="mt-1 text-xl font-black text-white tabular-nums">
                {isLoading ? '…' : value}
              </dd>
            </div>
          ))}
        </dl>

        <GroupRulesPreview
          groupId={userBetGroup.groupId}
          seasonYear={seasonYear}
        />
      </div>

      {/* Members */}
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-2xl bg-white/5"
            />
          ))}
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 p-8 text-center">
          <Users className="mx-auto h-10 w-10 text-gray-600" />
          <h3 className="mt-2 text-sm font-semibold text-white">
            Nenhuma solicitação
          </h3>
          <p className="mt-1 text-sm text-gray-400">
            Compartilhe o nome do grupo para a galera pedir para entrar.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {pendingRequests.length > 0 && (
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-yellow-100">
                <UserPlus className="h-4 w-4" />
                Solicitações pendentes
                <span className="rounded-full bg-yellow-300/15 px-2 py-0.5 text-[11px] tabular-nums">
                  {pendingRequests.length}
                </span>
              </h3>
              <ul className="space-y-2">{pendingRequests.map(renderMember)}</ul>
            </div>
          )}

          {members.length > 0 && (
            <div>
              <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-white">
                <Users className="text-primary-300 h-4 w-4" />
                Participantes
              </h3>
              <p className="mb-3 text-xs text-gray-500">
                {rankingLocked
                  ? 'O prazo já passou: ninguém pode ser removido até o bolão ser finalizado.'
                  : 'Quem for removido fica bloqueado e não volta pelo link de convite.'}
                {viewerIsOwner &&
                  ' Como criador, você também pode promover administradores.'}
              </p>
              <ul className="space-y-2">{members.map(renderMember)}</ul>
            </div>
          )}

          {blocked.length > 0 && (
            <div>
              <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-white">
                <UserX className="h-4 w-4 text-red-300" />
                Bloqueados
              </h3>
              <p className="mb-3 text-xs text-gray-500">
                Rejeitados ou removidos: não podem pedir para entrar nem usar o
                link de convite até serem desbloqueados.
              </p>
              <ul className="space-y-2">{blocked.map(renderMember)}</ul>
            </div>
          )}
        </div>
      )}

      <GroupAdminLog groupId={userBetGroup.groupId} />
    </div>
  )
}
