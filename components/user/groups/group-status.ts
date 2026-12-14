import type { ActiveSeasonAPIResponse } from '@/types/api'
import type { UserBetGroup } from '@/types/domain'

export type GroupStatusTone =
  'open' | 'urgent' | 'closed' | 'finished' | 'upcoming'

export interface GroupSeasonStatus {
  tone: GroupStatusTone
  label: string
  /** Bets can still be created/changed in this group. */
  canBet: boolean
}

const URGENT_MS = 48 * 60 * 60 * 1000

export const formatShortDateTime = (value: Date | string) =>
  new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

/**
 * Status of a group in the active season: each group has its own deadline
 * and may be finalized on its own, so this varies per group and per year.
 */
export function getGroupSeasonStatus(
  group: Pick<UserBetGroup, 'deadlineAt' | 'seasonClosedAt'>,
  seasonStatus: ActiveSeasonAPIResponse['status'] | undefined,
  seasonYear: number,
  now: number = Date.now()
): GroupSeasonStatus {
  if (group.seasonClosedAt) {
    return {
      tone: 'finished',
      label: `Bolão ${seasonYear} finalizado`,
      canBet: false,
    }
  }
  if (seasonStatus === 'FINISHED') {
    return {
      tone: 'finished',
      label: `Temporada ${seasonYear} encerrada`,
      canBet: false,
    }
  }
  if (seasonStatus === 'UPCOMING') {
    return {
      tone: 'upcoming',
      label: `Apostas ${seasonYear} em breve`,
      canBet: false,
    }
  }

  const deadline = new Date(group.deadlineAt).getTime()
  if (!Number.isFinite(deadline) || deadline <= now) {
    return { tone: 'closed', label: 'Apostas encerradas', canBet: false }
  }

  return {
    tone: deadline - now < URGENT_MS ? 'urgent' : 'open',
    label: `Apostas até ${formatShortDateTime(group.deadlineAt)}`,
    canBet: true,
  }
}

export const STATUS_TONE_CLASSES: Record<
  GroupStatusTone,
  { chip: string; dot: string }
> = {
  open: {
    chip: 'border-primary-400/30 bg-primary-400/10 text-primary-100',
    dot: 'bg-primary-300',
  },
  urgent: {
    chip: 'border-yellow-300/40 bg-yellow-300/10 text-yellow-100',
    dot: 'bg-yellow-300 animate-pulse',
  },
  closed: {
    chip: 'border-red-400/30 bg-red-500/10 text-red-200',
    dot: 'bg-red-400',
  },
  finished: {
    chip: 'border-white/15 bg-white/5 text-gray-300',
    dot: 'bg-gray-400',
  },
  upcoming: {
    chip: 'border-yellow-300/30 bg-yellow-300/10 text-yellow-100',
    dot: 'bg-yellow-300',
  },
}
