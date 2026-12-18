'use client'

import {
  formatPts,
  rankBadgeClass,
} from '@/components/leaderboard/leaderboard-ui'
import { cn } from '@/lib/utils'
import type { LeaderboardEntry } from '@/types/domain'
import { ChevronsDown } from 'lucide-react'

interface MyRankBarProps {
  entry: LeaderboardEntry
  total: number
  leaderScore: number
  onJump: () => void
}

/**
 * Mobile only: the user's own position stays pinned under the navbar while
 * scrolling a long ranking. Tap to jump to the full row.
 */
export default function MyRankBar({
  entry,
  total,
  leaderScore,
  onJump,
}: MyRankBarProps) {
  const gap = Math.max(0, leaderScore - entry.totalScore)

  return (
    <button
      type="button"
      onClick={onJump}
      aria-label={`Sua posição: ${entry.position}º de ${total}, ${entry.totalScore} pontos. Ir para a sua linha`}
      className="border-primary-400/40 bg-primary-900/95 sticky top-[4.25rem] z-30 flex min-h-12 w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left shadow-lg backdrop-blur-md lg:hidden"
    >
      <span
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-black tabular-nums',
          rankBadgeClass(entry.position)
        )}
      >
        {entry.position}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">
          Você · {entry.position}º de {total}
        </span>
        <span className="block text-[11px] text-gray-400">
          {gap === 0 ? 'na liderança' : `-${formatPts(gap)} do líder`}
        </span>
      </span>
      <span className="text-primary-100 text-xl font-black tabular-nums">
        {entry.totalScore}
        <span className="ml-0.5 text-[11px] font-normal text-gray-500">
          pts
        </span>
      </span>
      <ChevronsDown className="h-4 w-4 shrink-0 text-gray-400" />
    </button>
  )
}
