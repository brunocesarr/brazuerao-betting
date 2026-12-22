'use client'

import TeamOrderEditor from '@/components/betting/TeamOrderEditor'
import RetryError from '@/components/shared/RetryError'
import { sameOrder } from '@/lib/bet-draft'
import { useToast } from '@/lib/contexts/ToastContext'
import { getErrorMessage } from '@/lib/errors/error-utils'
import { useGroupScoringTable } from '@/lib/hooks/useGroupScoringTable'
import { cn } from '@/lib/utils'
import { getSecondHalf, saveSecondHalfBet } from '@/services/brazuerao.service'
import { type TeamPrediction } from '@/types'
import {
  type SecondHalfEntryAPIResponse,
  type SecondHalfOverviewAPIResponse,
} from '@/types/api'
import { type SecondHalfStatus } from '@/utils/second-half.utils'
import {
  ChevronDown,
  Info,
  Loader2,
  Lock,
  Pencil,
  Repeat2,
  RotateCcw,
} from 'lucide-react'
import { useSession } from 'next-auth/react'
import { useCallback, useEffect, useMemo, useState } from 'react'

interface SecondHalfSectionProps {
  groupId: string
  season: number
}

const ordinal = (position: number) => `${position}º`

const formatDate = (value: string) =>
  new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

const STATUS_CHIP: Record<
  Exclude<SecondHalfStatus, 'disabled'>,
  { label: string; tone: string }
> = {
  upcoming: { label: 'Em breve', tone: 'bg-white/10 text-gray-200' },
  open: {
    label: 'Palpites abertos',
    tone: 'bg-primary-500/20 text-primary-200',
  },
  locked: { label: 'Em andamento', tone: 'bg-yellow-300/15 text-yellow-200' },
  closed: { label: 'Encerrado', tone: 'bg-white/10 text-gray-300' },
}

/**
 * Second-half mini-bolão: a second chance for whoever fell behind. A new bet
 * made mid-season (after the main deadline, until the mini-bolão's own),
 * with its own ranking. Hidden when the group does not run it.
 */
export default function SecondHalfSection({
  groupId,
  season,
}: SecondHalfSectionProps) {
  const { showToast } = useToast()
  const { data: session } = useSession()
  const currentUserId = session?.user?.id
  const [reload, setReload] = useState(0)
  // The parent keys this section by group and season, so an answer here
  // always belongs to them; it stays on screen while a reload runs.
  const [data, setData] = useState<SecondHalfOverviewAPIResponse | null>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  // Team names top to bottom; null = the saved bet (or the current table).
  const [order, setOrder] = useState<string[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getSecondHalf(groupId, season)
      .then((result) => {
        if (cancelled) return
        setData(result)
        // Deep link from the betting page: open the section and show it.
        if (
          result.status !== 'disabled' &&
          window.location.hash === '#second-half'
        ) {
          setOpen(true)
          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search
          )
          requestAnimationFrame(() =>
            document
              .getElementById('second-half')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          )
        }
      })
      // Not viewable or unavailable: the section is simply omitted.
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [groupId, season, reload])

  // The table is only fetched when a bet is being made.
  const table = useGroupScoringTable(editing ? groupId : null, season)
  const currentTable = useMemo(() => table.data?.table ?? [], [table.data])

  const savedBet = data?.viewer.bet ?? null
  const baseOrder = useMemo(
    () => savedBet ?? currentTable.map((team) => team.name),
    [savedBet, currentTable]
  )
  const working = order ?? baseOrder

  const predictions: TeamPrediction[] = useMemo(() => {
    const shieldOf = new Map(currentTable.map((t) => [t.name, t.shield]))
    return working.map((name, index) => ({
      teamId: name,
      teamName: name,
      position: index + 1,
      shieldUrl: shieldOf.get(name),
    }))
  }, [working, currentTable])
  const currentPositionOf = useMemo(
    () => new Map(currentTable.map((team) => [team.name, team.position])),
    [currentTable]
  )

  const onChange = useCallback((next: TeamPrediction[]) => {
    setOrder(next.map((pred) => pred.teamName))
  }, [])

  if (!data || data.status === 'disabled') return null

  const { status, viewer, ranking } = data
  const chip = STATUS_CHIP[status]
  const me = ranking.find((row) => row.userId === currentUserId)
  const dirty = savedBet ? !sameOrder(working, savedBet) : working.length > 0

  const save = async () => {
    if (saving || working.length === 0) return
    setSaving(true)
    try {
      await saveSecondHalfBet(groupId, working)
      showToast({ type: 'success', message: 'Palpite do 2º turno salvo!' })
      setOrder(null)
      setEditing(false)
      setReload((value) => value + 1)
    } catch (error) {
      showToast({ type: 'error', message: getErrorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  const teaser =
    status === 'upcoming'
      ? `Abre quando as apostas principais fecharem · palpites até ${formatDate(data.deadlineAt!)}`
      : status === 'open'
        ? viewer.canBet && !viewer.bet
          ? `Você ainda não palpitou · até ${formatDate(data.deadlineAt!)}`
          : `Palpites até ${formatDate(data.deadlineAt!)}`
        : status === 'locked'
          ? 'Palpites revelados · ranking ao vivo'
          : 'Ranking final do mini-bolão'

  return (
    <section
      id="second-half"
      aria-labelledby="second-half-title"
      className={cn(
        'scroll-mt-24 rounded-3xl border bg-[#141414] p-3 shadow-xl sm:p-5',
        status === 'open' && viewer.canBet
          ? 'border-primary-400/30'
          : 'border-white/10'
      )}
    >
      <h2 id="second-half-title">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="second-half-content"
          className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="bg-primary-500/15 text-primary-300 grid h-9 w-9 shrink-0 place-items-center rounded-xl">
              <Repeat2 className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-lg font-bold text-white sm:text-xl">
                  Mini-bolão do 2º turno
                </span>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                    chip.tone
                  )}
                >
                  {chip.label}
                </span>
              </span>
              {!open && (
                <span className="block text-xs font-normal text-gray-400">
                  {teaser}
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

      <div id="second-half-content" hidden={!open} className="mt-4 space-y-4">
        <p className="flex gap-2 px-1 text-xs text-gray-400">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Uma segunda chance para quem ficou para trás: um novo palpite feito
            no meio da temporada, com ranking próprio. Vale a pontuação padrão
            do grupo (bônus e kamikaze ficam de fora) e não mexe no ranking
            principal.
            {data.deadlineAt && (
              <>
                {' '}
                Palpites até{' '}
                <strong className="text-gray-200">
                  {formatDate(data.deadlineAt)}
                </strong>
                .
              </>
            )}
          </span>
        </p>

        {status === 'upcoming' && (
          <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
            Os palpites abrem quando as apostas principais do grupo fecharem
            {data.mainDeadlineAt && <> ({formatDate(data.mainDeadlineAt)})</>}.
          </p>
        )}

        {status === 'open' && !viewer.isMember && (
          <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
            Só quem participa do grupo pode palpitar no mini-bolão.
          </p>
        )}

        {me && !editing && (
          <p
            role="status"
            className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-gray-200"
          >
            {status === 'closed' ? 'Você terminou em ' : 'Hoje você está em '}
            <strong className="text-white">
              {ordinal(me.position)}
            </strong> com {me.totalScore} pts no mini-bolão.
          </p>
        )}

        {viewer.canBet && !editing && (
          <div className="border-primary-400/30 bg-primary-500/10 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-gray-200">
              {viewer.bet
                ? 'Seu palpite está salvo. Dá para mudar até o prazo.'
                : 'Monte sua tabela do fim do campeonato. Ela começa pela classificação atual.'}
            </p>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="bg-primary-500 hover:bg-primary-400 inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-colors"
            >
              <Pencil className="h-4 w-4" aria-hidden />
              {viewer.bet ? 'Editar palpite' : 'Fazer palpite'}
            </button>
          </div>
        )}

        {viewer.canBet && editing && (
          <div>
            {table.loading && (
              <div className="space-y-2" aria-busy="true">
                <div className="h-72 animate-pulse rounded-2xl bg-white/[0.04]" />
              </div>
            )}
            {!table.loading && (table.error || currentTable.length === 0) && (
              <RetryError
                title="Não foi possível carregar a tabela do campeonato"
                onRetry={table.retry}
              />
            )}
            {!table.loading && currentTable.length > 0 && (
              <>
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <h3 className="text-sm font-bold tracking-wider text-gray-300 uppercase">
                    Seu palpite
                  </h3>
                  <button
                    type="button"
                    onClick={() => setOrder(null)}
                    disabled={order === null}
                    className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-gray-300 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                    {savedBet ? 'Desfazer mudanças' : 'Voltar à tabela atual'}
                  </button>
                </div>
                <TeamOrderEditor
                  predictions={predictions}
                  onChange={onChange}
                  label="Seu palpite do 2º turno"
                  disabled={saving}
                  deltaOf={(pred) => {
                    const current = currentPositionOf.get(pred.teamName)
                    return current === undefined
                      ? null
                      : current - pred.position
                  }}
                  deltaReference="a tabela atual"
                />

                {/* Pinned above the phone tab bar while the list scrolls. */}
                <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mt-3 lg:bottom-4">
                  <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#1b1b1b]/95 p-2 shadow-2xl shadow-black/60 backdrop-blur">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(false)
                        setOrder(null)
                      }}
                      disabled={saving}
                      className="min-h-11 rounded-xl px-3 text-sm font-semibold text-gray-300 hover:bg-white/10"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={save}
                      disabled={saving || !dirty}
                      className="bg-primary-500 hover:bg-primary-400 inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                    >
                      {saving && (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      )}
                      {savedBet ? 'Salvar mudanças' : 'Salvar palpite'}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {status !== 'upcoming' && (
          <Ranking
            data={data}
            currentUserId={currentUserId}
            expanded={expanded}
            onToggle={(userId) =>
              setExpanded((value) => (value === userId ? null : userId))
            }
          />
        )}
      </div>
    </section>
  )
}

function Ranking({
  data,
  currentUserId,
  expanded,
  onToggle,
}: {
  data: SecondHalfOverviewAPIResponse
  currentUserId: string | undefined
  expanded: string | null
  onToggle: (userId: string) => void
}) {
  const { ranking, revealed, status } = data

  if (!data.tableAvailable) {
    return (
      <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
        A tabela do campeonato não carregou, então o ranking do mini-bolão ficou
        indisponível. Tente de novo mais tarde.
      </p>
    )
  }

  if (ranking.length === 0) {
    return (
      <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-300">
        {status === 'open'
          ? 'Ninguém palpitou ainda.'
          : 'Ninguém palpitou no mini-bolão.'}
      </p>
    )
  }

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
        <h3 className="text-sm font-bold tracking-wider text-gray-300 uppercase">
          {status === 'closed' ? 'Ranking final' : 'Ranking do mini-bolão'}
        </h3>
        <span className="text-xs text-gray-400">
          {ranking.length} {ranking.length === 1 ? 'palpite' : 'palpites'}
        </span>
      </div>
      {!revealed && (
        <p className="mb-2 flex items-center gap-1.5 px-1 text-xs text-gray-400">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Os palpites dos outros aparecem quando o prazo acabar.
        </p>
      )}
      <ol className="space-y-1.5" aria-label="Ranking do mini-bolão">
        {ranking.map((row) => (
          <RankingRow
            key={row.userId}
            row={row}
            isMe={row.userId === currentUserId}
            open={expanded === row.userId}
            onToggle={() => onToggle(row.userId)}
          />
        ))}
      </ol>
    </div>
  )
}

function RankingRow({
  row,
  isMe,
  open,
  onToggle,
}: {
  row: SecondHalfEntryAPIResponse
  isMe: boolean
  open: boolean
  onToggle: () => void
}) {
  const canExpand = row.predictions.length > 0
  return (
    <li
      className={cn(
        'rounded-xl border text-sm',
        isMe
          ? 'border-primary-400/40 bg-primary-500/10'
          : 'border-white/10 bg-black/20'
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        disabled={!canExpand}
        aria-expanded={canExpand ? open : undefined}
        className="grid min-h-11 w-full grid-cols-[2.25rem_minmax(0,1fr)_auto_1.25rem] items-center gap-2 px-2 py-1.5 text-left"
      >
        <span className="text-center text-xs font-black text-gray-300 tabular-nums">
          {ordinal(row.position)}
        </span>
        <span className="truncate font-medium text-white">
          {row.username}
          {isMe && <span className="text-gray-400"> (você)</span>}
        </span>
        <span className="text-right text-xs text-gray-300 tabular-nums">
          <strong className="text-sm text-white">{row.totalScore}</strong> pts
        </span>
        {canExpand ? (
          <ChevronDown
            className={cn(
              'h-4 w-4 text-gray-400 transition-transform',
              open && 'rotate-180'
            )}
            aria-hidden
          />
        ) : (
          <span />
        )}
      </button>
      {canExpand && open && (
        <ol
          aria-label={`Palpite de ${row.username}`}
          className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-white/10 px-3 py-2 text-xs text-gray-300"
        >
          {row.predictions.map((team, index) => (
            <li key={team} className="flex min-w-0 gap-1.5">
              <span className="w-7 shrink-0 text-right text-gray-500 tabular-nums">
                {ordinal(index + 1)}
              </span>
              <span className="truncate">{team}</span>
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}
