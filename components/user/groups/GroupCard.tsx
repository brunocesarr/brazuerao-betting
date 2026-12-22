import {
  getGroupSeasonStatus,
  STATUS_TONE_CLASSES,
} from '@/components/user/groups/group-status'
import { DefaultValues } from '@/constants/constants'
import { cn } from '@/lib/utils'
import type { ActiveSeasonAPIResponse } from '@/types/api'
import { type UserBetGroup } from '@/types/domain'
import {
  BookOpen,
  Crown,
  Globe,
  ListOrdered,
  Lock,
  LogOut,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import Link from 'next/link'
import InviteButtons from './InviteButtons'

interface GroupCardProps {
  group: UserBetGroup
  variant: 'my-group' | 'available'
  isSelected?: boolean
  season?: ActiveSeasonAPIResponse | null
  seasonYear: number
  onSelectGroup?: (groupId: string) => void
  onJoinRequest?: (groupId: string) => void
  onDeleteGroup?: (groupId: string) => void
  onExitGroup?: (groupId: string) => void
}

const FOOTER_ACTION =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-red-300/80 transition-colors hover:bg-red-500/10 hover:text-red-200'

const ACTION_BASE =
  'inline-flex min-h-11 min-w-0 flex-1 basis-[7.5rem] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors'

export default function GroupCard({
  onSelectGroup,
  onDeleteGroup,
  onExitGroup,
  group,
  variant,
  isSelected,
  season,
  seasonYear,
  onJoinRequest,
}: GroupCardProps) {
  const isMyGroup = variant === 'my-group'
  const isAdmin =
    !!group.roleGroupId &&
    group.roleGroupId === DefaultValues.adminGroupRule?.id
  // Only the owner deletes the group; promoted admins just leave it.
  // Without the flag (older cached data) keep the previous behavior.
  const isOwner = group.isOwner ?? isAdmin
  const isPending =
    !!group.requestStatusId &&
    group.requestStatusId === DefaultValues.pendingRequestStatus?.id
  const isApproved =
    !!group.requestStatusId &&
    group.requestStatusId === DefaultValues.approvedRequestStatus?.id

  const status = getGroupSeasonStatus(group, season?.status, seasonYear)
  const tone = STATUS_TONE_CLASSES[status.tone]
  const rulesHref = `/rules?season=${seasonYear}&groupId=${encodeURIComponent(group.groupId)}`

  return (
    <article
      className={cn(
        'relative flex min-w-0 flex-col gap-4 rounded-2xl border bg-black/20 p-4 transition-all duration-200 sm:p-5',
        isSelected
          ? 'border-primary-400/60 ring-primary-400/30 shadow-[0_0_24px_rgba(56,203,211,0.15)] ring-2'
          : 'hover:border-primary-400/30 border-white/10 hover:bg-white/[0.04]'
      )}
    >
      {/* Header */}
      <div className="flex min-w-0 items-start justify-between gap-2 sm:gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="bg-primary-600/30 text-primary-100 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-lg font-black uppercase sm:h-11 sm:w-11">
            {group.name.charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            {/* Quebra em até 2 linhas em vez de forçar a largura (nowrap) */}
            <h3
              className="line-clamp-2 leading-snug font-bold break-words text-white"
              title={group.name}
            >
              {group.name}
            </h3>
            <p className="flex items-center gap-1 text-xs text-gray-400">
              {group.isPrivate ? (
                <Lock className="h-3 w-3 shrink-0" />
              ) : (
                <Globe className="h-3 w-3 shrink-0" />
              )}
              {group.isPrivate ? 'Privado' : 'Público'}
            </p>
          </div>
        </div>

        {isMyGroup && isAdmin && (
          <span
            title={isOwner ? 'Criador' : 'Admin'}
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold min-[360px]:px-2.5',
              isOwner
                ? 'from-yellow-300 to-yellow-600 text-primary-900 bg-gradient-to-r'
                : 'bg-primary-500/20 text-primary-100'
            )}
          >
            {isOwner ? (
              <Crown className="h-3 w-3" />
            ) : (
              <ShieldCheck className="h-3 w-3" />
            )}
            <span className="sr-only min-[360px]:not-sr-only">
              {isOwner ? 'Criador' : 'Admin'}
            </span>
          </span>
        )}
        {isMyGroup && isPending && (
          <span className="shrink-0 rounded-full border border-yellow-300/40 bg-yellow-300/10 px-2.5 py-1 text-[11px] font-semibold text-yellow-100">
            Pendente
          </span>
        )}
      </div>

      {/* Challenge */}
      {group.challenge ? (
        <div className="min-w-0 rounded-xl border border-white/5 bg-white/[0.03] p-3">
          <p className="text-[10px] font-semibold tracking-[0.18em] text-yellow-300/80 uppercase">
            Desafio
          </p>
          <p className="mt-1 line-clamp-3 text-sm break-words text-gray-300">
            {group.challenge}
          </p>
        </div>
      ) : (
        <p className="text-sm text-gray-500 italic">Sem desafio definido.</p>
      )}

      {/* Season status (per group and per year) */}
      {(!isMyGroup || isApproved) && (
        <span
          className={cn(
            'inline-flex w-fit max-w-full items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium',
            tone.chip
          )}
        >
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', tone.dot)} />
          <span className="min-w-0 break-words">{status.label}</span>
        </span>
      )}
      {isMyGroup && isPending && (
        <p className="text-xs text-yellow-100/80">
          Aguardando aprovação de um administrador.
        </p>
      )}

      {/* Actions: quebram para a linha de baixo quando não cabem */}
      <div className="mt-auto flex min-w-0 flex-wrap gap-2 pt-1">
        {isMyGroup && isApproved && status.canBet && (
          <Link
            href={`/betting?groupId=${encodeURIComponent(group.groupId)}`}
            className="btn-primary min-h-11 min-w-0 flex-1 basis-[7.5rem] rounded-xl px-3 py-2 text-sm"
          >
            <ListOrdered className="h-4 w-4 shrink-0" />
            Apostar
          </Link>
        )}

        <Link
          href={rulesHref}
          className={cn(
            ACTION_BASE,
            'border border-white/10 bg-white/5 text-gray-200 hover:bg-white/10'
          )}
          title={`Regras do grupo em ${seasonYear}`}
        >
          <BookOpen className="h-4 w-4 shrink-0" />
          Regras
        </Link>

        {isMyGroup && isAdmin && (
          <button
            type="button"
            onClick={() => onSelectGroup?.(group.groupId)}
            aria-pressed={isSelected}
            className={cn(
              ACTION_BASE,
              'border-primary-400/30 bg-primary-500/10 text-primary-100 hover:bg-primary-500/20 border'
            )}
          >
            <Settings2 className="h-4 w-4 shrink-0" />
            Gerenciar
          </button>
        )}

        {isMyGroup && isAdmin && isApproved && (
          <InviteButtons groupId={group.groupId} groupName={group.name} />
        )}

        {!isMyGroup && (
          <button
            type="button"
            onClick={() => onJoinRequest?.(group.groupId)}
            className="btn-primary min-h-11 min-w-0 flex-1 basis-[10rem] rounded-xl px-3 py-2 text-sm"
          >
            <Send className="h-4 w-4 shrink-0" />
            Pedir para entrar
          </button>
        )}
      </div>

      {isMyGroup && (
        // The owner can leave (the group is handed over) or delete it;
        // deleting is a separate, explicit action.
        <div className="flex flex-wrap items-center justify-end gap-1 self-end">
          <button
            type="button"
            onClick={() => onExitGroup?.(group.groupId)}
            className={FOOTER_ACTION}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {isPending ? 'Cancelar solicitação' : 'Sair do grupo'}
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => onDeleteGroup?.(group.groupId)}
              className={FOOTER_ACTION}
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              Apagar grupo
            </button>
          )}
        </div>
      )}
    </article>
  )
}
