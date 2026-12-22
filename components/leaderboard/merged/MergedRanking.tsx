'use client'

import { cn } from '@/lib/utils'
import type { MergedLeaderboardEntry } from '@/types/api'
import { leaderboardDetailsHref } from '@/utils/leaderboard-details.utils'
import { mergedEntryKey } from '@/utils/merged-leaderboard.utils'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { groupDotClass } from './merged-ui'

interface MergedRankingProps {
  entries: MergedLeaderboardEntry[]
  /** Selected groups, in selection order (gives each its color). */
  groups: { groupId: string; name: string }[]
  viewerId?: string | null
  season: number
}

const ALL = 'all'

/**
 * The merged classification. One row per bet: the same person in two groups
 * shows up twice, each row tagged with its group. The group chips only
 * filter the list: positions stay those of the merged ranking.
 */
export default function MergedRanking({
  entries,
  groups,
  viewerId,
  season,
}: MergedRankingProps) {
  const [filter, setFilter] = useState<string>(ALL)
  const colorOf = new Map(
    groups.map((group, index) => [group.groupId, groupDotClass(index)])
  )
  const activeFilter = groups.some((g) => g.groupId === filter) ? filter : ALL
  const visible =
    activeFilter === ALL
      ? entries
      : entries.filter((entry) => entry.groupId === activeFilter)

  return (
    <section aria-labelledby="merged-ranking-title" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h2
          id="merged-ranking-title"
          className="text-lg font-bold text-white sm:text-xl"
        >
          Classificação
        </h2>
        <p className="text-xs text-gray-400">
          {entries.length} {entries.length === 1 ? 'aposta' : 'apostas'}
        </p>
      </div>

      {groups.length > 1 && (
        <div
          role="group"
          aria-label="Mostrar apostas de"
          className="-mx-1 flex gap-2 overflow-x-auto overscroll-x-contain px-1 pb-1 [scrollbar-width:none]! [&::-webkit-scrollbar]:hidden"
        >
          {[{ groupId: ALL, name: 'Todos' }, ...groups].map((group) => {
            const active = activeFilter === group.groupId
            return (
              <button
                key={group.groupId}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(group.groupId)}
                className={cn(
                  'focus-visible:ring-primary-400 inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3 text-sm whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:outline-none',
                  active
                    ? 'border-primary-400/60 bg-primary-500/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/20'
                )}
              >
                {group.groupId !== ALL && (
                  <span
                    aria-hidden
                    className={cn(
                      'h-2 w-2 rounded-full',
                      colorOf.get(group.groupId)
                    )}
                  />
                )}
                <span className="max-w-[10rem] truncate">{group.name}</span>
              </button>
            )
          })}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-gray-400">
          Nenhuma aposta{' '}
          {activeFilter === ALL ? 'nestes grupos' : 'neste grupo'} na temporada{' '}
          {season}.
        </p>
      ) : (
        <ol
          className="space-y-2"
          aria-label="Classificação com os grupos juntos"
        >
          {visible.map((entry) => {
            const isMe = !!viewerId && entry.userId === viewerId
            return (
              <li key={mergedEntryKey(entry)}>
                <Link
                  href={leaderboardDetailsHref(
                    entry.userId,
                    entry.groupId,
                    season
                  )}
                  className={cn(
                    'focus-visible:ring-primary-400 flex min-h-16 items-center gap-3 rounded-2xl border px-3 py-2.5 transition-colors focus-visible:ring-2 focus-visible:outline-none sm:px-4',
                    isMe
                      ? 'border-primary-400/50 bg-primary-500/10'
                      : 'border-white/10 bg-white/[0.03] hover:border-white/20'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold tabular-nums',
                      entry.position === 1
                        ? 'bg-yellow-300 text-black'
                        : entry.position === 2
                          ? 'bg-gray-200 text-black'
                          : entry.position === 3
                            ? 'bg-amber-600 text-white'
                            : 'bg-white/10 text-white'
                    )}
                  >
                    {entry.position}º
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-white">
                      {entry.username}
                      {isMe && (
                        <span className="text-primary-300 font-normal">
                          {' '}
                          (você)
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-gray-400">
                      <span
                        aria-hidden
                        className={cn(
                          'h-2 w-2 shrink-0 rounded-full',
                          colorOf.get(entry.groupId) ?? 'bg-gray-400'
                        )}
                      />
                      <span className="truncate">{entry.groupName}</span>
                    </span>
                  </span>

                  <span className="shrink-0 text-right">
                    <span className="text-lg font-bold text-white tabular-nums">
                      {entry.totalScore}
                    </span>
                    <span className="ml-0.5 text-xs text-gray-400">pts</span>
                  </span>
                  <ChevronRight
                    aria-hidden
                    className="h-4 w-4 shrink-0 text-gray-500"
                  />
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
