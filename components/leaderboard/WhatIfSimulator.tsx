'use client'

import TeamOrderEditor from '@/components/betting/TeamOrderEditor'
import RetryError from '@/components/shared/RetryError'
import { useGroupScoringTable } from '@/lib/hooks/useGroupScoringTable'
import { cn } from '@/lib/utils'
import { type TeamPrediction } from '@/types'
import { type SeasonRuleAPIResponse } from '@/types/api'
import { type LeaderboardEntry } from '@/types/domain'
import {
  countMovedTeams,
  simulateRanking,
  tableFromOrder,
} from '@/utils/simulator.utils'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Info,
  RotateCcw,
  Wand2,
} from 'lucide-react'
import { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react'

interface WhatIfSimulatorProps {
  groupId: string
  season: number
  entries: LeaderboardEntry[]
  /** Rules the group is scored with that season (frozen snapshot). */
  rules: SeasonRuleAPIResponse[]
  currentUserId?: string
}

const ordinal = (position: number) => `${position}º`

/**
 * "What if…?": the user rearranges the real table and sees how the group
 * ranking would look. Everything runs in the browser with the same scoring
 * as the API. Mounted only once bets are revealed (the caller decides): the
 * simulation needs everybody's bet.
 */
export default function WhatIfSimulator({
  groupId,
  season,
  entries,
  rules,
  currentUserId,
}: WhatIfSimulatorProps) {
  const [open, setOpen] = useState(false)
  // The table is only fetched once the section is opened.
  const { data, loading, error, retry } = useGroupScoringTable(
    open ? groupId : null,
    season
  )
  const realTable = useMemo(() => data?.table ?? [], [data])

  // Team names top to bottom; null = the real order.
  const [order, setOrder] = useState<string[] | null>(null)
  const rankingRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLDivElement>(null)

  const simulatedTable = useMemo(
    () => (order ? tableFromOrder(realTable, order) : realTable),
    [order, realTable]
  )
  const realPositionOf = useMemo(
    () => new Map(realTable.map((team) => [team.name, team.position])),
    [realTable]
  )

  const predictions: TeamPrediction[] = useMemo(
    () =>
      simulatedTable.map((team) => ({
        teamId: team.name,
        teamName: team.name,
        position: team.position,
        shieldUrl: team.shield,
      })),
    [simulatedTable]
  )
  // The ranking trails the drag a little on slow phones, never the list.
  const deferredTable = useDeferredValue(simulatedTable)
  const ranking = useMemo(
    () =>
      realTable.length > 0 && rules.length > 0
        ? simulateRanking(entries, rules, realTable, deferredTable)
        : [],
    [entries, rules, realTable, deferredTable]
  )
  const moved = countMovedTeams(realTable, simulatedTable)
  const me = ranking.find((row) => row.userId === currentUserId)

  const commit = useCallback((next: TeamPrediction[]) => {
    setOrder(next.map((pred) => pred.teamName))
  }, [])

  const resetTable = () => setOrder(null)

  const scrollToRanking = () =>
    rankingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const scrollToTable = () =>
    tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const leader = ranking[0]

  const tableLabel = data?.closed
    ? 'Começa pela tabela final do campeonato.'
    : 'Começa pela tabela atual do campeonato.'

  return (
    <section
      aria-labelledby="whatif-title"
      className="rounded-3xl border border-white/10 bg-[#141414] p-3 shadow-xl sm:p-5"
    >
      <h2 id="whatif-title">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="whatif-content"
          className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left"
        >
          <span className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-yellow-300/15 text-yellow-300">
              <Wand2 className="h-4 w-4" aria-hidden />
            </span>
            <span>
              <span className="block text-lg font-bold text-white sm:text-xl">
                Simulador: e se…?
              </span>
              {!open && (
                <span className="block text-xs font-normal text-gray-400">
                  Mexa na tabela e veja como o ranking do grupo ficaria
                </span>
              )}
            </span>
          </span>
          <ChevronDown
            className={cn(
              'h-5 w-5 shrink-0 text-gray-400 transition-transform',
              open && 'rotate-180'
            )}
          />
        </button>
      </h2>

      <div id="whatif-content" hidden={!open} className="mt-4">
        {open && loading && (
          <div className="space-y-2" aria-busy="true">
            <div className="h-16 animate-pulse rounded-2xl bg-white/[0.04]" />
            <div className="h-72 animate-pulse rounded-2xl bg-white/[0.04]" />
          </div>
        )}

        {open && !loading && (error || (data && realTable.length === 0)) && (
          <RetryError
            title="Não foi possível carregar a tabela do campeonato"
            onRetry={retry}
          />
        )}

        {open && !loading && realTable.length > 0 && rules.length === 0 && (
          <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
            As regras de pontuação do grupo não carregaram. Atualize o ranking e
            tente de novo.
          </p>
        )}

        {open && !loading && realTable.length > 0 && rules.length > 0 && (
          <>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex gap-2 px-1 text-xs text-gray-400">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  {tableLabel} Arraste, use as setas ou toque na posição. Só
                  vale a pontuação padrão: bônus e kamikaze ficam de fora. Nada
                  aqui é salvo.
                </span>
              </p>
              <button
                type="button"
                onClick={resetTable}
                disabled={moved === 0}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                <RotateCcw className="h-4 w-4" aria-hidden />
                Voltar à tabela real
              </button>
            </div>

            {me && (
              <div
                role="status"
                aria-live="polite"
                className="border-primary-400/30 bg-primary-500/10 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3"
              >
                <p className="text-sm text-gray-200">
                  {moved === 0 ? (
                    <>
                      Hoje você está em{' '}
                      <strong className="text-white">
                        {ordinal(me.position)}
                      </strong>{' '}
                      com {me.total} pts. Mexa na tabela para simular.
                    </>
                  ) : (
                    <>
                      Você iria de{' '}
                      <strong className="text-white">
                        {ordinal(me.realPosition)}
                      </strong>{' '}
                      para{' '}
                      <strong className="text-white">
                        {ordinal(me.position)}
                      </strong>{' '}
                      ({me.realTotal} → {me.total} pts)
                    </>
                  )}
                </p>
                {moved > 0 && <MoveBadge move={me.move} />}
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
              <div ref={tableRef} className="min-w-0 scroll-mt-24">
                <TeamOrderEditor
                  predictions={predictions}
                  onChange={commit}
                  label="Tabela simulada do campeonato"
                  deltaOf={(pred) => {
                    const real = realPositionOf.get(pred.teamName)
                    return real === undefined ? null : real - pred.position
                  }}
                  deltaReference="a tabela real"
                />

                {/* Phones: the ranking sits below 20 rows, so a bar pinned
                  above the tab bar keeps the result in sight while the
                  table is being changed. */}
                {leader && (
                  <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mt-3 lg:hidden">
                    <button
                      type="button"
                      onClick={scrollToRanking}
                      className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-yellow-300/30 bg-[#1f1d12]/95 px-3 py-2 text-left shadow-2xl shadow-black/60 backdrop-blur"
                    >
                      <span className="min-w-0 flex-1 space-y-0.5 text-xs text-gray-300">
                        <span className="flex items-center gap-1.5">
                          <span className="shrink-0">1º</span>
                          <strong className="min-w-0 truncate text-white">
                            {leader.username}
                          </strong>
                          <span className="shrink-0 tabular-nums">
                            {leader.total} pts
                          </span>
                          {!me && moved > 0 && leader.move !== 0 && (
                            <MoveBadge move={leader.move} />
                          )}
                        </span>
                        {me && me.userId !== leader.userId && (
                          <span className="flex items-center gap-1.5">
                            <span className="shrink-0">
                              {ordinal(me.position)}
                            </span>
                            <strong className="text-white">Você</strong>
                            <span className="shrink-0 tabular-nums">
                              {me.total} pts
                            </span>
                          </span>
                        )}
                      </span>
                      {me && moved > 0 && <MoveBadge move={me.move} />}
                      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-yellow-200">
                        Ranking
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div
                ref={rankingRef}
                className="scroll-mt-24 lg:sticky lg:top-24"
              >
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <h3 className="text-sm font-bold tracking-wider text-gray-300 uppercase">
                    Ranking simulado
                  </h3>
                  <button
                    type="button"
                    onClick={scrollToTable}
                    className="flex min-h-11 items-center gap-1 text-xs font-semibold text-yellow-200 lg:hidden"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                    Mexer na tabela
                  </button>
                </div>
                <ol className="space-y-1.5" aria-label="Ranking simulado">
                  {ranking.map((row) => {
                    const isMe = row.userId === currentUserId
                    const points = row.total - row.realTotal
                    return (
                      <li
                        key={row.userId}
                        className={cn(
                          'grid min-h-11 grid-cols-[2.25rem_minmax(0,1fr)_auto_auto] items-center gap-2 rounded-xl border px-2 py-1.5 text-sm',
                          isMe
                            ? 'border-primary-400/40 bg-primary-500/10'
                            : 'border-white/10 bg-black/20'
                        )}
                      >
                        <span className="text-center text-xs font-black text-gray-300 tabular-nums">
                          {ordinal(row.position)}
                        </span>
                        <span className="truncate font-medium text-white">
                          {row.username}
                          {isMe && (
                            <span className="text-gray-400"> (você)</span>
                          )}
                        </span>
                        <span className="text-right text-xs text-gray-300 tabular-nums">
                          <strong className="text-sm text-white">
                            {row.total}
                          </strong>{' '}
                          pts
                          {points !== 0 && (
                            <span className="block text-[11px] text-gray-400">
                              {points > 0 ? `+${points}` : points}
                            </span>
                          )}
                        </span>
                        <MoveBadge move={row.move} compact />
                      </li>
                    )
                  })}
                </ol>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

/** Positions gained or lost against the real ranking (icon + number + label). */
function MoveBadge({
  move,
  compact = false,
}: {
  move: number
  compact?: boolean
}) {
  if (move === 0) {
    return (
      <span
        className="w-12 text-center text-xs text-gray-500"
        title="Mesma posição do ranking real"
      >
        =<span className="sr-only"> mesma posição do ranking real</span>
      </span>
    )
  }
  const up = move > 0
  const label = up
    ? `subiu ${move} posição(ões) em relação ao ranking real`
    : `caiu ${Math.abs(move)} posição(ões) em relação ao ranking real`
  return (
    <span
      title={label}
      className={cn(
        'inline-flex items-center justify-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums',
        compact && 'w-12',
        up ? 'bg-primary-400/15 text-primary-200' : 'bg-red-500/15 text-red-300'
      )}
    >
      {up ? (
        <ArrowUp className="h-3 w-3" aria-hidden />
      ) : (
        <ArrowDown className="h-3 w-3" aria-hidden />
      )}
      {Math.abs(move)}
      <span className="sr-only"> {label}</span>
    </span>
  )
}
