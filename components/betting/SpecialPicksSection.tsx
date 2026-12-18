'use client'

import { BetGroupSelectSimple } from '@/components/betting/BetGroupSelect'
import { Button } from '@/components/shared/Button'
import { useToast } from '@/lib/contexts/ToastContext'
import {
  deleteSpecialPick,
  getGroupSpecialPicks,
  saveSpecialPick,
} from '@/services/special-pick.service'
import {
  type GroupSpecialPicks,
  type SpecialPick,
  type SpecialPickKind,
  type UserBetGroup,
} from '@/types/domain'
import { Heart, Loader2, Lock, Zap } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

interface SpecialPicksSectionProps {
  /** The user's groups; only those with an extra rule on are shown. */
  groups: UserBetGroup[]
  /** Group chosen above in the page, used as the starting point. */
  preferredGroupId: string | null
  userId: string | undefined
  /** Team names of the season, any order. */
  teams: string[]
  /** The season is not accepting bets (finished or not started). */
  seasonClosed: boolean
}

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback

export default function SpecialPicksSection({
  groups,
  preferredGroupId,
  userId,
  teams,
  seasonClosed,
}: SpecialPicksSectionProps) {
  const extraGroups = useMemo(
    () => groups.filter((g) => g.bonusRuleEnabled || g.kamikazeRuleEnabled),
    [groups]
  )
  const [chosenGroupId, setGroupId] = useState<string | null>(null)
  const [data, setData] = useState<GroupSpecialPicks | null>(null)
  const [loading, setLoading] = useState(false)
  const { showToast } = useToast()

  // The user's own choice, else the group picked above, else the first one
  // (derived while rendering, so it never lags behind `extraGroups`).
  const isExtra = (id: string | null) =>
    id !== null && extraGroups.some((g) => g.groupId === id)
  const groupId = isExtra(chosenGroupId)
    ? chosenGroupId
    : isExtra(preferredGroupId)
      ? preferredGroupId
      : (extraGroups[0]?.groupId ?? null)

  const load = useCallback(async () => {
    if (!groupId) return
    setLoading(true)
    try {
      setData(await getGroupSpecialPicks(groupId))
    } catch (error) {
      setData(null)
      showToast({
        type: 'error',
        message: messageOf(error, 'Falha ao carregar as regras extras.'),
      })
    } finally {
      setLoading(false)
    }
  }, [groupId, showToast])

  useEffect(() => {
    void load()
  }, [load])

  if (extraGroups.length === 0) return null

  const group = extraGroups.find((g) => g.groupId === groupId)
  const locked =
    seasonClosed ||
    !!data?.closedAt ||
    (group ? new Date(group.deadlineAt).getTime() <= Date.now() : true)
  const mine = (kind: SpecialPickKind) =>
    data?.picks.find((p) => p.userId === userId && p.kind === kind)

  return (
    <section
      aria-labelledby="extras-title"
      className="rounded-3xl border border-white/10 bg-[#141414] p-3 shadow-xl sm:p-5"
    >
      <div className="mb-4 px-1">
        <h2
          id="extras-title"
          className="text-lg font-bold text-white sm:text-xl"
        >
          Regras extras
        </h2>
        <p className="mt-1 text-xs text-gray-400 sm:text-sm">
          Valem por grupo e são somadas à pontuação normal. Independem da sua
          classificação acima.
        </p>
      </div>

      {extraGroups.length > 1 && (
        <div className="mb-4">
          <BetGroupSelectSimple
            groups={extraGroups}
            value={groupId ?? undefined}
            onValueChange={setGroupId}
          />
        </div>
      )}

      {loading && !data ? (
        <p className="flex items-center gap-2 px-1 text-sm text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
        </p>
      ) : (
        data &&
        groupId && (
          <div className="grid gap-4 md:grid-cols-2">
            {data.flags.bonus && (
              <PickCard
                key={`${groupId}-BONUS`}
                kind="BONUS"
                config={data.config}
                groupId={groupId}
                teams={teams}
                pick={mine('BONUS')}
                locked={locked}
                onChanged={load}
              />
            )}
            {data.flags.kamikaze && (
              <PickCard
                key={`${groupId}-KAMIKAZE`}
                kind="KAMIKAZE"
                config={data.config}
                groupId={groupId}
                teams={teams}
                pick={mine('KAMIKAZE')}
                locked={locked}
                onChanged={load}
              />
            )}
          </div>
        )
      )}
    </section>
  )
}

type Config = GroupSpecialPicks['config']

/** Card text with the group's real numbers (they are customizable). */
const cardMeta = (kind: SpecialPickKind, config: Config) =>
  kind === 'BONUS'
    ? {
        icon: Heart,
        title: 'Time do coração',
        text: `Escolha o seu time e a posição final dele. Se acertar, ganha +${config.bonusPoints} pontos. O grupo pode contestar a escolha.`,
        optional: false,
      }
    : {
        icon: Zap,
        title: 'Kamikaze',
        text: `Opcional. Escolha um time e a posição final: acertar faz a pontuação da posição valer ${config.kamikazeMultiplier}×, errar tira ${config.kamikazePenalty} pontos.`,
        optional: true,
      }

const selectClass =
  'focus:ring-primary-400 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60'

function PickCard({
  kind,
  config,
  groupId,
  teams,
  pick,
  locked,
  onChanged,
}: {
  kind: SpecialPickKind
  config: Config
  groupId: string
  teams: string[]
  pick: SpecialPick | undefined
  locked: boolean
  onChanged: () => Promise<void>
}) {
  const { showToast } = useToast()
  const meta = cardMeta(kind, config)
  const Icon = meta.icon
  const [team, setTeam] = useState(pick?.team ?? '')
  const [position, setPosition] = useState(pick ? String(pick.position) : '')
  const [busy, setBusy] = useState(false)

  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [teams]
  )
  const dirty =
    team !== (pick?.team ?? '') ||
    position !== (pick ? String(pick.position) : '')
  const canSave = !locked && !busy && !!team && !!position && dirty

  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true)
    try {
      await action()
      await onChanged()
      showToast({ type: 'success', message: done })
    } catch (error) {
      showToast({
        type: 'error',
        message: messageOf(error, 'Não foi possível salvar.'),
      })
    } finally {
      setBusy(false)
    }
  }

  const save = () =>
    run(
      () =>
        saveSpecialPick({
          groupId,
          kind,
          team,
          position: Number(position),
        }),
      'Aposta extra salva.'
    )

  const remove = () =>
    run(async () => {
      await deleteSpecialPick(groupId, kind)
      setTeam('')
      setPosition('')
    }, 'Aposta extra removida.')

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-start gap-3">
        <Icon className="text-primary-300 mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <h3 className="text-sm font-bold text-white">
            {meta.title}
            {meta.optional && (
              <span className="ml-2 text-[11px] font-normal text-gray-400">
                opcional
              </span>
            )}
          </h3>
          <p className="text-xs text-gray-400">{meta.text}</p>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
        <select
          aria-label={`${meta.title}: time`}
          className={selectClass}
          value={team}
          onChange={(event) => setTeam(event.target.value)}
          disabled={locked || busy}
        >
          <option value="">Time...</option>
          {sortedTeams.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label={`${meta.title}: posição final`}
          className={selectClass}
          value={position}
          onChange={(event) => setPosition(event.target.value)}
          disabled={locked || busy}
        >
          <option value="">Pos.</option>
          {teams.map((_, index) => (
            <option key={index + 1} value={index + 1}>
              {index + 1}º
            </option>
          ))}
        </select>
      </div>

      {pick?.status === 'DENIED' && (
        <p role="status" className="text-xs text-red-300">
          Negada por um administrador
          {pick.denyNote ? `: ${pick.denyNote}` : '.'} Escolher outro time
          reabre a aposta.
        </p>
      )}
      {pick && pick.status === 'ACTIVE' && pick.contests.length > 0 && (
        <p role="status" className="text-xs text-yellow-200">
          Contestada por {pick.contests.length}{' '}
          {pick.contests.length === 1 ? 'pessoa' : 'pessoas'}. Um administrador
          decide.
        </p>
      )}

      {locked ? (
        <p className="flex items-center gap-1.5 text-xs text-gray-400">
          <Lock className="h-3.5 w-3.5" />
          {pick
            ? 'Aposta travada: o prazo acabou.'
            : 'Sem aposta. O prazo acabou.'}
        </p>
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="primary"
            onClick={save}
            disabled={!canSave}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar'}
          </Button>
          {pick && (
            <Button
              type="button"
              variant="secondary"
              onClick={remove}
              disabled={busy}
            >
              Remover
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
