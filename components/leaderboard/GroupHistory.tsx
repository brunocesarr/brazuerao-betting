'use client'

import { getGroupHistory } from '@/services/brazuerao.service'
import { GroupHistoryEntryAPIResponse } from '@/types/api'
import { Trophy } from 'lucide-react'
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
      className="mt-8 rounded-lg border border-gray-700 bg-[#2a2a2a] p-6"
    >
      <h2
        id="group-history-title"
        className="mb-4 flex items-center gap-2 text-lg font-bold text-white"
      >
        <Trophy size={20} className="text-yellow-400" aria-hidden />
        Histórico do grupo
      </h2>

      <ul className="divide-y divide-gray-700">
        {closed.map((entry) => {
          const payers = entry.payers ?? []

          return (
            <li key={entry.year}>
              <button
                type="button"
                onClick={() => onSelectSeason(entry.year)}
                aria-current={entry.year === selectedSeason}
                className={`flex w-full flex-col gap-2 py-3 text-left transition-colors hover:bg-white/5 sm:flex-row sm:items-center sm:justify-between sm:px-2 ${
                  entry.year === selectedSeason ? 'bg-white/5' : ''
                }`}
              >
                <span className="text-lg font-semibold text-white">
                  {entry.year}
                </span>

                <span className="flex flex-col gap-1 text-sm sm:flex-1 sm:px-6">
                  <span className="text-gray-300">
                    <span aria-hidden>🏆 </span>
                    {entry.winners.length > 1 ? 'Campeões' : 'Campeão'}:{' '}
                    {entry.winners.length > 0
                      ? formatPeople(entry.winners)
                      : 'Sem vencedor'}
                  </span>
                  {payers.length > 0 && (
                    <span className="text-red-300">
                      <span aria-hidden>💸 </span>
                      {payers.length > 1 ? 'Pagaram' : 'Pagou'}:{' '}
                      {formatPeople(payers)}
                    </span>
                  )}
                </span>

                <span className="text-sm text-gray-400">
                  {entry.participants}{' '}
                  {entry.participants === 1 ? 'participante' : 'participantes'}
                  {entry.me &&
                    ` · você: ${entry.me.position}º (${entry.me.totalScore} pts)`}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
