'use client'

import { cn } from '@/lib/utils'
import type { LeaderboardEntry } from '@/types/domain'
import { buildHeadToHead } from '@/utils/head-to-head.utils'
import { ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'

interface HeadToHeadSectionProps {
  entries: LeaderboardEntry[]
  /** Pre-selected first player (the signed-in user, when in the group). */
  currentUserId?: string
}

const SELECT =
  'min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm font-semibold text-white'

/**
 * Two bets side by side: pick any two players of the group. Mounted only
 * once bets are locked (the caller decides), never while they are secret.
 */
export default function HeadToHeadSection({
  entries,
  currentUserId,
}: HeadToHeadSectionProps) {
  const [open, setOpen] = useState(false)
  const withBets = entries.filter((entry) => entry.predictions.length > 0)

  const [aId, setAId] = useState(
    () =>
      withBets.find((entry) => entry.userId === currentUserId)?.userId ??
      withBets[0]?.userId ??
      ''
  )
  const [bId, setBId] = useState(
    () =>
      withBets.find((entry) => entry.userId !== aId)?.userId ??
      withBets[1]?.userId ??
      ''
  )

  const a = withBets.find((entry) => entry.userId === aId)
  const b = withBets.find((entry) => entry.userId === bId)
  const result = useMemo(
    () => (a && b ? buildHeadToHead(a.predictions, b.predictions) : null),
    [a, b]
  )

  if (withBets.length < 2) return null

  const label = (entry: LeaderboardEntry) =>
    entry.userId === currentUserId ? `${entry.username} (você)` : entry.username

  return (
    <section
      aria-labelledby="h2h-title"
      className="rounded-3xl border border-white/10 bg-[#141414] p-3 shadow-xl sm:p-5"
    >
      <h2 id="h2h-title">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="h2h-content"
          className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left"
        >
          <span>
            <span className="block text-lg font-bold text-white sm:text-xl">
              Comparar duas apostas
            </span>
            {!open && (
              <span className="block text-xs font-normal text-gray-400">
                Toque para ver duas apostas lado a lado
              </span>
            )}
          </span>
          <ChevronDown
            className={cn(
              'h-5 w-5 shrink-0 text-gray-400 transition-transform',
              open && 'rotate-180'
            )}
          />
        </button>
      </h2>

      <div id="h2h-content" hidden={!open} className="mt-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { id: aId, set: setAId, other: bId, name: 'Primeiro jogador' },
            { id: bId, set: setBId, other: aId, name: 'Segundo jogador' },
          ].map((picker) => (
            <label key={picker.name} className="block">
              <span className="sr-only">{picker.name}</span>
              <select
                value={picker.id}
                onChange={(event) => picker.set(event.target.value)}
                className={SELECT}
              >
                {withBets.map((entry) => (
                  <option
                    key={entry.userId}
                    value={entry.userId}
                    disabled={entry.userId === picker.other}
                  >
                    {label(entry)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        {a && b && result && (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">
                <dt className="text-[11px] tracking-wider text-gray-400 uppercase">
                  Posições iguais
                </dt>
                <dd className="text-xl font-black text-white tabular-nums">
                  {result.samePositions}
                  <span className="text-sm font-normal text-gray-500">
                    {' '}
                    de {result.rows.length}
                  </span>
                </dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">
                <dt className="text-[11px] tracking-wider text-gray-400 uppercase">
                  Distância média
                </dt>
                <dd className="text-xl font-black text-white tabular-nums">
                  {result.avgDistance.toLocaleString('pt-BR')}
                  <span className="text-sm font-normal text-gray-500">
                    {' '}
                    posições
                  </span>
                </dd>
              </div>
            </dl>

            {result.biggestGaps.length > 0 && (
              <p className="mt-3 px-1 text-xs text-gray-400">
                Maiores diferenças:{' '}
                {result.biggestGaps.map((gap, i) => (
                  <span key={gap.team}>
                    {i > 0 && ' · '}
                    <strong className="text-gray-200">{gap.team}</strong>{' '}
                    {gap.posA}º × {gap.posB}º
                  </span>
                ))}
              </p>
            )}

            <div
              role="table"
              aria-label="Apostas lado a lado"
              className="mt-4 space-y-1.5"
            >
              <div
                role="row"
                className="grid grid-cols-[2rem_1fr_1fr] gap-2 px-2 text-[11px] font-semibold tracking-wider text-gray-500 uppercase"
              >
                <span role="columnheader">#</span>
                <span role="columnheader" className="truncate">
                  {a.username}
                </span>
                <span role="columnheader" className="truncate">
                  {b.username}
                </span>
              </div>
              {result.rows.map((row) => (
                <div
                  key={row.position}
                  role="row"
                  className={cn(
                    'grid min-h-11 grid-cols-[2rem_1fr_1fr] items-center gap-2 rounded-xl border px-2 py-1.5 text-sm',
                    row.same
                      ? 'border-primary-400/40 bg-primary-500/10 text-white'
                      : 'border-white/10 bg-black/20 text-gray-200'
                  )}
                >
                  <span
                    role="cell"
                    className="text-center text-xs font-black text-gray-400 tabular-nums"
                  >
                    {row.position}
                  </span>
                  <span role="cell" className="truncate font-medium">
                    {row.a ?? '—'}
                  </span>
                  <span role="cell" className="truncate font-medium">
                    {row.b ?? '—'}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
