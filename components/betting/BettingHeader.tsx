'use client'

import { cn } from '@/lib/utils'
import { CalendarClock, Clock, Target, Users } from 'lucide-react'
import { useEffect, useState } from 'react'

export type BettingStatus = 'open' | 'closed' | 'finished' | 'upcoming'

const STATUS_STYLES: Record<
  BettingStatus,
  { label: string; chip: string; dot: string }
> = {
  open: {
    label: 'Apostas abertas',
    chip: 'border-primary-400/40 bg-primary-400/10 text-primary-100',
    dot: 'bg-primary-300 animate-pulse',
  },
  closed: {
    label: 'Apostas encerradas',
    chip: 'border-red-400/30 bg-red-500/10 text-red-200',
    dot: 'bg-red-400',
  },
  finished: {
    label: 'Temporada encerrada',
    chip: 'border-white/15 bg-white/5 text-gray-300',
    dot: 'bg-gray-400',
  },
  upcoming: {
    label: 'Apostas em breve',
    chip: 'border-yellow-300/30 bg-yellow-300/10 text-yellow-100',
    dot: 'bg-yellow-300',
  },
}

const URGENT_MS = 48 * 60 * 60 * 1000

/** Time left until `target`, refreshed every 30 s. */
function useCountdown(target: Date | null) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!target) return
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [target])

  if (!target) return null
  const diff = target.getTime() - now
  if (diff <= 0) return null

  const days = Math.floor(diff / 86_400_000)
  const hours = Math.floor((diff % 86_400_000) / 3_600_000)
  const minutes = Math.floor((diff % 3_600_000) / 60_000)

  const label =
    days > 0
      ? `${days}d ${hours}h`
      : hours > 0
        ? `${hours}h ${minutes}min`
        : `${Math.max(minutes, 1)}min`

  return { label, urgent: diff < URGENT_MS }
}

interface BettingHeaderProps {
  seasonYear: number
  isSeasonLoading: boolean
  status: BettingStatus
  deadline: Date | null
  teamsCount: number
  targetLabel: string
}

export default function BettingHeader({
  seasonYear,
  isSeasonLoading,
  status,
  deadline,
  teamsCount,
  targetLabel,
}: BettingHeaderProps) {
  const countdown = useCountdown(status === 'open' ? deadline : null)
  const statusStyle = STATUS_STYLES[status]

  const deadlineLabel = deadline
    ? deadline.toLocaleString('pt-BR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Sem prazo definido'

  return (
    <header className="border-primary-500/20 from-primary-800 relative overflow-hidden rounded-3xl border bg-gradient-to-br via-[#0f1c1d] to-[#161616] p-4 shadow-2xl sm:p-8">
      <div
        aria-hidden
        className="bg-primary-500/20 pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-purple-600/10 blur-3xl"
      />

      <div className="relative flex flex-col gap-4 sm:gap-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-xl">
          <p className="text-primary-300 text-[11px] font-semibold tracking-[0.18em] uppercase sm:text-xs sm:tracking-[0.2em]">
            Brasileirão Série A{isSeasonLoading ? '' : ` · ${seasonYear}`}
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white min-[360px]:text-3xl sm:text-4xl">
            Monte sua classificação
          </h1>
          <p className="mt-2 text-sm text-gray-300 sm:text-base">
            Ordene os times do campeão ao rebaixado. Quanto mais você acertar,
            mais alto sobe no ranking do seu grupo.
          </p>
        </div>

        <div className="flex flex-row flex-wrap items-center gap-2 sm:gap-3 md:flex-col md:items-end">
          <span
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold',
              statusStyle.chip
            )}
          >
            <span className={cn('h-2 w-2 rounded-full', statusStyle.dot)} />
            {statusStyle.label}
          </span>

          {countdown && (
            <div
              className={cn(
                'rounded-2xl border px-3 py-1.5 text-left sm:px-4 sm:py-2 md:text-right',
                countdown.urgent
                  ? 'border-yellow-300/40 bg-yellow-300/10'
                  : 'border-white/10 bg-black/20'
              )}
              aria-live="polite"
            >
              <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-gray-400 uppercase md:justify-end">
                <Clock className="h-3.5 w-3.5" />
                Fecha em
              </p>
              <p
                className={cn(
                  'text-xl font-black tabular-nums sm:text-2xl',
                  countdown.urgent ? 'text-yellow-200' : 'text-white'
                )}
              >
                {countdown.label}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Mobile: Times + Prazo lado a lado, Destino na linha inteira */}
      <dl className="relative mt-5 grid grid-flow-row-dense grid-cols-2 gap-2 sm:mt-6 sm:grid-cols-3 sm:gap-3">
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
          <Target className="text-primary-300 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <dt className="text-[11px] tracking-wider text-gray-400 uppercase">
              Times
            </dt>
            <dd className="text-sm font-semibold text-white">
              {teamsCount > 0 ? teamsCount : '—'}
            </dd>
          </div>
        </div>
        <div className="col-span-2 flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 sm:col-span-1">
          <Users className="text-primary-300 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <dt className="text-[11px] tracking-wider text-gray-400 uppercase">
              Destino
            </dt>
            <dd className="truncate text-sm font-semibold text-white">
              {targetLabel}
            </dd>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
          <CalendarClock className="text-primary-300 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <dt className="text-[11px] tracking-wider text-gray-400 uppercase">
              Prazo
            </dt>
            <dd className="truncate text-sm font-semibold text-white">
              {deadlineLabel}
            </dd>
          </div>
        </div>
      </dl>
    </header>
  )
}
