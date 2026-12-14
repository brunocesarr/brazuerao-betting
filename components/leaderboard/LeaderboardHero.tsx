import { ordinal } from '@/components/leaderboard/leaderboard-ui'
import { cn } from '@/lib/utils'
import type { LeaderboardEntry } from '@/types/domain'
import { Crown, LocateFixed, Trophy, Users } from 'lucide-react'

export type HeroTone = 'open' | 'live' | 'finished' | 'upcoming'

export interface HeroStatus {
  tone: HeroTone
  label: string
}

const TONES: Record<HeroTone, { chip: string; dot: string }> = {
  open: {
    chip: 'border-primary-400/40 bg-primary-400/10 text-primary-100',
    dot: 'bg-primary-300 animate-pulse',
  },
  live: {
    chip: 'border-red-400/30 bg-red-500/10 text-red-100',
    dot: 'bg-red-400 animate-pulse',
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

interface LeaderboardHeroProps {
  title: string
  season: number
  status: HeroStatus
  participants: number
  leader?: LeaderboardEntry
  myEntry?: LeaderboardEntry
  onJumpToMe?: () => void
  isLoading?: boolean
}

export default function LeaderboardHero({
  title,
  season,
  status,
  participants,
  leader,
  myEntry,
  onJumpToMe,
  isLoading = false,
}: LeaderboardHeroProps) {
  const tone = TONES[status.tone]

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

      <div className="relative flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="text-primary-300 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold tracking-[0.16em] uppercase sm:text-xs sm:tracking-[0.2em]">
            <Trophy className="h-4 w-4 shrink-0" />
            Ranking · Temporada {season}
          </p>
          <h1
            className="mt-2 line-clamp-2 text-2xl font-black tracking-tight break-words text-white min-[360px]:text-3xl sm:text-4xl"
            title={title}
          >
            {title}
          </h1>
          <span
            className={cn(
              'mt-3 inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold sm:text-sm',
              tone.chip
            )}
          >
            <span className={cn('h-2 w-2 shrink-0 rounded-full', tone.dot)} />
            <span className="min-w-0 break-words">{status.label}</span>
          </span>
        </div>

        {onJumpToMe && (
          <button
            type="button"
            onClick={onJumpToMe}
            className="btn-primary w-full shrink-0 rounded-xl md:w-auto"
          >
            <LocateFixed className="h-4 w-4" />
            Ir para minha posição
          </button>
        )}
      </div>

      <dl className="relative mt-5 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-3">
        <div className="min-w-0 rounded-xl border border-white/10 bg-black/20 px-2.5 py-2.5 sm:px-3">
          <dt className="flex items-center gap-1 text-[10px] tracking-wider text-gray-400 uppercase sm:gap-1.5 sm:text-[11px]">
            <Users className="text-primary-300 h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Jogadores</span>
          </dt>
          <dd className="text-lg font-black text-white tabular-nums sm:text-xl">
            {isLoading ? '…' : participants}
          </dd>
        </div>
        <div className="min-w-0 rounded-xl border border-yellow-400/20 bg-yellow-400/[0.05] px-2.5 py-2.5 sm:px-3">
          <dt className="flex items-center gap-1 text-[10px] tracking-wider text-yellow-300/90 uppercase sm:gap-1.5 sm:text-[11px]">
            <Crown className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Líder</span>
          </dt>
          <dd
            className="truncate text-sm font-bold text-white sm:text-base"
            title={leader?.username}
          >
            {isLoading ? '…' : leader ? leader.username : '—'}
          </dd>
          {leader && !isLoading && (
            <dd className="text-[11px] text-yellow-200/80 tabular-nums">
              {leader.totalScore} pts
            </dd>
          )}
        </div>
        <div className="min-w-0 rounded-xl border border-white/10 bg-black/20 px-2.5 py-2.5 sm:px-3">
          <dt className="flex items-center gap-1 text-[10px] tracking-wider text-gray-400 uppercase sm:gap-1.5 sm:text-[11px]">
            <LocateFixed className="text-primary-300 h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Você</span>
          </dt>
          <dd className="text-lg font-black text-white tabular-nums sm:text-xl">
            {isLoading ? '…' : myEntry ? ordinal(myEntry.position) : '—'}
          </dd>
          {myEntry && !isLoading && (
            <dd className="text-primary-200 text-[11px] tabular-nums">
              {myEntry.totalScore} pts
            </dd>
          )}
        </div>
      </dl>
    </header>
  )
}
