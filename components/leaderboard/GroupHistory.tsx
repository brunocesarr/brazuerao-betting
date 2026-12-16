'use client'

import { cn } from '@/lib/utils'
import { getGroupHistory } from '@/services/brazuerao.service'
import { type GroupHistoryEntryAPIResponse } from '@/types/api'
import { Coins, Crown, History, LocateFixed, Users } from 'lucide-react'
import { useEffect, useState } from 'react'

interface GroupHistoryProps {
  groupId: string
  selectedSeason: number
  onSelectSeason: (year: number) => void
}

type Person = { username: string; totalScore: number }

const formatPeople = (people: Person[]) =>
  people.map((p) => `${p.username} (${p.totalScore} pts)`).join(', ')

export function GroupHistory({
  groupId,
  selectedSeason,
  onSelectSeason,
}: GroupHistoryProps) {
  // Keyed by group so a stale response never shows under another group.
  const [loaded, setLoaded] = useState<{
    groupId: string
    entries: GroupHistoryEntryAPIResponse[]
  } | null>(null)
  const entries = loaded?.groupId === groupId ? loaded.entries : []

  useEffect(() => {
    let cancelled = false
    getGroupHistory(groupId)
      .then((history) => {
        if (!cancelled) setLoaded({ groupId, entries: history.seasons })
      })
      // Not viewable or unavailable: the history section is simply omitted.
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [groupId])

  const closed = entries.filter((entry) => entry.closed)
  if (closed.length === 0) return null

  return (
    <section
      aria-labelledby="group-history-title"
      className="rounded-3xl border border-white/10 bg-[#141414] p-4 shadow-xl sm:p-6"
    >
      <div className="mb-4 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-yellow-400/15 text-yellow-300">
          <History className="h-5 w-5" />
        </span>
        <div>
          <h2
            id="group-history-title"
            className="text-base font-bold text-white sm:text-lg"
          >
            Histórico do grupo
          </h2>
          <p className="text-xs text-gray-400">
            Campeões e quem pagou a prenda. Toque em um ano para ver o ranking.
          </p>
        </div>
      </div>

      <ul className="space-y-2">
        {closed.map((entry) => {
          const payers = entry.payers ?? []
          const active = entry.year === selectedSeason

          return (
            <li key={entry.year}>
              <button
                type="button"
                onClick={() => onSelectSeason(entry.year)}
                aria-current={active}
                className={cn(
                  'w-full rounded-2xl border p-4 text-left transition-colors',
                  active
                    ? 'border-primary-400/50 bg-primary-500/10'
                    : 'border-white/10 bg-black/20 hover:border-white/20'
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <span className="text-2xl font-black text-white tabular-nums sm:w-20">
                    {entry.year}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <p className="flex items-start gap-1.5 text-gray-200">
                      <Crown className="mt-0.5 h-4 w-4 shrink-0 text-yellow-300" />
                      <span>
                        <span className="text-gray-400">
                          {entry.winners.length > 1 ? 'Campeões' : 'Campeão'}
                          :{' '}
                        </span>
                        {entry.winners.length > 0
                          ? formatPeople(entry.winners)
                          : 'Sem vencedor'}
                      </span>
                    </p>
                    {payers.length > 0 && (
                      <p className="flex items-start gap-1.5 text-red-200">
                        <Coins className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          <span className="text-red-300/70">
                            {payers.length > 1 ? 'Pagaram' : 'Pagou'}:{' '}
                          </span>
                          {formatPeople(payers)}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs sm:flex-col sm:items-end">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-gray-300">
                      <Users className="h-3.5 w-3.5" />
                      {entry.participants}{' '}
                      {entry.participants === 1
                        ? 'participante'
                        : 'participantes'}
                    </span>
                    {entry.me && (
                      <span className="bg-primary-500/15 text-primary-100 inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold">
                        <LocateFixed className="h-3.5 w-3.5" />
                        Você: {entry.me.position}º · {entry.me.totalScore} pts
                      </span>
                    )}
                  </div>
                </div>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
