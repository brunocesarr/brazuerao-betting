import {
  initialsOf,
  ordinal,
  rankRingClass,
} from '@/components/leaderboard/leaderboard-ui'
import { cn } from '@/lib/utils'
import type { LeaderboardEntry } from '@/types/domain'
import { Crown } from 'lucide-react'

interface PodiumProps {
  entries: LeaderboardEntry[]
  currentUsername?: string | null
}

const BASE_HEIGHT: Record<number, string> = {
  0: 'h-24 sm:h-28',
  1: 'h-16 sm:h-20',
  2: 'h-12 sm:h-14',
}

/** Top 3 (display order 2-1-3). Ties keep their shared position. */
export default function Podium({ entries, currentUsername }: PodiumProps) {
  const top = entries.slice(0, 3)
  if (top.length < 3) return null

  const slots = [
    { entry: top[1], rank: 1 },
    { entry: top[0], rank: 0 },
    { entry: top[2], rank: 2 },
  ]

  return (
    <section
      aria-label="Pódio"
      className="rounded-3xl border border-white/10 bg-[#141414] px-3 pt-6 shadow-xl sm:px-6"
    >
      <ol className="grid grid-cols-3 items-end gap-2 sm:gap-4">
        {slots.map(({ entry, rank }) => {
          const isMe = currentUsername === entry.username
          const isFirst = rank === 0
          return (
            <li
              key={entry.userId}
              className="flex min-w-0 flex-col items-center text-center"
            >
              {isFirst && (
                <Crown className="mb-1 h-6 w-6 text-yellow-300 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]" />
              )}
              <span
                className={cn(
                  'rounded-full bg-gradient-to-br p-[3px]',
                  rankRingClass(entry.position)
                )}
              >
                <span
                  className={cn(
                    'grid place-items-center rounded-full bg-[#0f1c1d] font-black text-white',
                    isFirst
                      ? 'h-16 w-16 text-xl sm:h-20 sm:w-20 sm:text-2xl'
                      : 'h-12 w-12 text-base sm:h-16 sm:w-16 sm:text-lg'
                  )}
                >
                  {initialsOf(entry.username)}
                </span>
              </span>
              <p
                className={cn(
                  'mt-2 w-full truncate text-xs font-semibold sm:text-sm',
                  isMe ? 'text-primary-200' : 'text-white'
                )}
                title={entry.username}
              >
                {entry.username}
                {isMe && ' (você)'}
              </p>
              <p
                className={cn(
                  'font-black tabular-nums',
                  isFirst
                    ? 'text-2xl text-yellow-200 sm:text-3xl'
                    : 'text-lg text-gray-200 sm:text-xl'
                )}
              >
                {entry.totalScore}
                <span className="ml-0.5 text-[11px] font-semibold text-gray-500">
                  pts
                </span>
              </p>
              <div
                className={cn(
                  'mt-2 grid w-full place-items-center rounded-t-2xl border-x border-t',
                  BASE_HEIGHT[rank],
                  isFirst
                    ? 'border-yellow-400/30 bg-gradient-to-b from-yellow-400/20 to-yellow-400/[0.02]'
                    : 'border-white/10 bg-gradient-to-b from-white/10 to-white/[0.02]'
                )}
              >
                <span
                  className={cn(
                    'text-2xl font-black sm:text-3xl',
                    isFirst ? 'text-yellow-200/80' : 'text-white/40'
                  )}
                >
                  {ordinal(entry.position)}
                </span>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
