'use client'

import { Button } from '@/components/shared/Button'
import { useToast } from '@/lib/contexts/ToastContext'
import { cn } from '@/lib/utils'
import {
  contestSpecialPick,
  getGroupSpecialPicks,
  reviewSpecialPick,
  withdrawSpecialPickContest,
} from '@/services/special-pick.service'
import {
  type GroupSpecialPicks,
  type SpecialLine,
  type SpecialPick,
} from '@/types/domain'
import { Heart, Loader2, ShieldAlert, Zap } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

interface SpecialLinesProps {
  /** Owner of the lines (the row's user). */
  userId: string
  groupId: string
  season: number
  /** True: points are in the total. False: a projection until the close. */
  final: boolean
  lines: SpecialLine[]
  /** Reload the ranking after an audit action. */
  onChanged?: () => void
}

const META = {
  BONUS: { icon: Heart, label: 'Time do coração' },
  KAMIKAZE: { icon: Zap, label: 'Kamikaze' },
} as const

const messageOf = (error: unknown) =>
  error instanceof Error && error.message
    ? error.message
    : 'Não foi possível concluir a ação.'

const signed = (points: number) => (points > 0 ? `+${points}` : `${points}`)

/**
 * The extra picks of one member (bonus favorite team, kamikaze), each with
 * what it is worth. Everyone in the group sees them from the start. Audit:
 * any other member can contest a bonus pick, a group admin denies or keeps
 * it, until the season is frozen. Audit data loads on demand; viewers who
 * are not members simply get no controls.
 */
export default function SpecialLines({
  userId,
  groupId,
  season,
  final,
  lines,
  onChanged,
}: SpecialLinesProps) {
  const { showToast } = useToast()
  const [audit, setAudit] = useState<GroupSpecialPicks | null>(null)
  const [busy, setBusy] = useState(false)
  const [contesting, setContesting] = useState(false)
  const [reason, setReason] = useState('')
  const [denyNote, setDenyNote] = useState('')

  const hasBonus = lines.some((line) => line.kind === 'BONUS')

  const loadAudit = useCallback(async () => {
    try {
      setAudit(await getGroupSpecialPicks(groupId, season))
    } catch {
      setAudit(null) // not a member (public view): read-only
    }
  }, [groupId, season])

  useEffect(() => {
    if (hasBonus && !final) void loadAudit()
  }, [hasBonus, final, loadAudit])

  if (lines.length === 0) return null

  const bonusPick: SpecialPick | undefined = audit?.picks.find(
    (pick) => pick.userId === userId && pick.kind === 'BONUS'
  )
  const viewerId = audit?.viewer.userId
  const isOwn = viewerId === userId
  const myContest = bonusPick?.contests.find((c) => c.userId === viewerId)
  const canAudit = !final && !!audit && !!bonusPick

  const act = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await action()
      showToast({ type: 'success', message: done })
      setContesting(false)
      setReason('')
      setDenyNote('')
      await loadAudit()
      onChanged?.()
    } catch (error) {
      showToast({ type: 'error', message: messageOf(error) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4">
      <p className="mb-2 flex flex-wrap items-center gap-x-1.5 text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
        Regras extras
        <span className="font-normal text-gray-500 normal-case">
          {final
            ? '· já somadas ao total'
            : '· projeção, só entram no total quando a temporada for encerrada'}
        </span>
      </p>

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {lines.map((line) => {
          const meta = META[line.kind]
          const Icon = meta.icon
          const denied = line.status === 'DENIED'
          return (
            <li
              key={line.kind}
              className="min-w-0 rounded-2xl border border-white/10 bg-[#141414] p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-gray-200">
                  <Icon className="text-primary-300 h-4 w-4 shrink-0" />
                  {meta.label}
                </p>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                    line.score > 0 && 'bg-primary-500/15 text-primary-200',
                    line.score < 0 && 'bg-red-500/15 text-red-300',
                    line.score === 0 && 'bg-white/5 text-gray-400'
                  )}
                >
                  {signed(line.score)}
                  {!final && ' (proj.)'}
                </span>
              </div>
              <p className="mt-2 text-xs text-gray-300">
                <span className="font-semibold text-white">{line.team}</span> em{' '}
                {line.position}º lugar
              </p>
              {denied && (
                <p className="mt-1 text-xs text-red-300">
                  Escolha negada por um administrador: vale 0.
                  {bonusPick?.denyNote ? ` ${bonusPick.denyNote}` : ''}
                </p>
              )}
              {!denied && line.contests > 0 && (
                <p className="mt-1 flex items-center gap-1 text-xs text-yellow-200">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Contestada por {line.contests}{' '}
                  {line.contests === 1 ? 'pessoa' : 'pessoas'}
                </p>
              )}
            </li>
          )
        })}
      </ul>

      {canAudit && bonusPick && (
        <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
          {/* Contests (visible to every member) */}
          {bonusPick.contests.length > 0 && (
            <ul className="space-y-1 text-xs text-gray-300">
              {bonusPick.contests.map((contest) => (
                <li key={contest.userId}>
                  <span className="font-semibold text-yellow-200">
                    {contest.username}:
                  </span>{' '}
                  {contest.reason}
                </li>
              ))}
            </ul>
          )}

          {/* Member: contest or withdraw */}
          {!isOwn &&
            (myContest ? (
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  act(
                    () => withdrawSpecialPickContest(bonusPick.id),
                    'Contestação retirada.'
                  )
                }
              >
                Retirar minha contestação
              </Button>
            ) : contesting ? (
              <div className="space-y-2">
                <label className="block text-xs text-gray-400">
                  Por que esta escolha não é de boa-fé?
                  <textarea
                    className="focus:ring-primary-400 mt-1 w-full resize-none rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:ring-2"
                    rows={2}
                    maxLength={300}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={busy || reason.trim().length < 3}
                    onClick={() =>
                      act(
                        () => contestSpecialPick(bonusPick.id, reason),
                        'Contestação enviada ao administrador.'
                      )
                    }
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      'Enviar contestação'
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => setContesting(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setContesting(true)}
              >
                Contestar escolha
              </Button>
            ))}

          {/* Admin: deny or keep (never on their own pick) */}
          {audit?.viewer.canReview && !isOwn && (
            <div className="space-y-2 border-t border-white/10 pt-3">
              <p className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
                Decisão do administrador
              </p>
              {bonusPick.status === 'ACTIVE' && (
                <input
                  className="focus:ring-primary-400 h-10 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:ring-2"
                  placeholder="Motivo (opcional)"
                  maxLength={300}
                  value={denyNote}
                  onChange={(event) => setDenyNote(event.target.value)}
                />
              )}
              <div className="flex flex-wrap gap-2">
                {bonusPick.status === 'ACTIVE' && (
                  <Button
                    type="button"
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      act(
                        () =>
                          reviewSpecialPick(
                            bonusPick.id,
                            'DENY',
                            denyNote || undefined
                          ),
                        'Escolha negada: vale 0 pontos.'
                      )
                    }
                  >
                    Negar escolha
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    act(
                      () => reviewSpecialPick(bonusPick.id, 'KEEP'),
                      'Escolha mantida.'
                    )
                  }
                >
                  {bonusPick.status === 'DENIED'
                    ? 'Reabilitar escolha'
                    : 'Manter escolha'}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
