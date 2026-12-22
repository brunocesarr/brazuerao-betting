'use client'

import TeamCrest from '@/components/betting/TeamCrest'
import { useGroupScoringTable } from '@/lib/hooks/useGroupScoringTable'
import { cn } from '@/lib/utils'
import { type LeaderboardEntry } from '@/types/domain'
import {
  buildGroupConsensus,
  type ConsensusTeam,
} from '@/utils/group-consensus.utils'
import { ChevronDown, Flame, Shuffle, Users } from 'lucide-react'
import { useMemo, useState } from 'react'

interface GroupConsensusSectionProps {
  groupId: string
  season: number
  entries: LeaderboardEntry[]
  currentUserId?: string
}

/** Sequential scale: one hue (primary-400), more opaque = more members. */
const HEAT_RGB = '56, 203, 211'
const heatAlpha = (count: number, members: number) =>
  count === 0 ? 0 : 0.14 + 0.86 * (count / members)

const oneDecimal = (value: number) =>
  value.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

/**
 * The group's "average bet": where the members put each team (heat map),
 * where the viewer went against the group and the boldest pick that is
 * right. Mounted only once bets are revealed (the caller decides).
 */
export default function GroupConsensusSection({
  groupId,
  season,
  entries,
  currentUserId,
}: GroupConsensusSectionProps) {
  const [open, setOpen] = useState(false)
  // Phones have no hover: a tapped cell shows its detail above the map.
  const [selected, setSelected] = useState<{
    team: string
    position: number
  } | null>(null)
  // The table only adds the real positions and the boldest hit: the rest
  // works without it, so a failure just hides those parts.
  const { data } = useGroupScoringTable(open ? groupId : null, season)
  const table = useMemo(() => data?.table ?? [], [data])

  const consensus = useMemo(
    () => buildGroupConsensus(entries, { viewerId: currentUserId, table }),
    [entries, currentUserId, table]
  )
  const shieldOf = useMemo(
    () => new Map(table.map((team) => [team.name, team.shield])),
    [table]
  )

  if (consensus.members < 2) return null

  const live = !data?.closed
  const bold = consensus.boldestHit
  const isViewerInGroup = consensus.teams.some((team) => team.mine !== null)
  const positions = Array.from({ length: consensus.size }, (_, i) => i + 1)
  const selectedTeam = selected
    ? consensus.teams.find((team) => team.team === selected.team)
    : undefined
  const selectedDetail =
    selected && selectedTeam
      ? cellLabel(selectedTeam, selected.position, consensus.members, live)
      : null

  return (
    <section
      aria-labelledby="consensus-title"
      className="rounded-3xl border border-white/10 bg-[#141414] p-3 shadow-xl sm:p-5"
    >
      <h2 id="consensus-title">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="consensus-content"
          className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left"
        >
          <span className="flex items-center gap-3">
            <span className="bg-primary-500/15 text-primary-300 grid h-9 w-9 shrink-0 place-items-center rounded-xl">
              <Users className="h-4 w-4" aria-hidden />
            </span>
            <span>
              <span className="block text-lg font-bold text-white sm:text-xl">
                Palpite médio do grupo
              </span>
              {!open && (
                <span className="block text-xs font-normal text-gray-400">
                  Onde o grupo pôs cada time, e onde você foi do contra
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

      <div id="consensus-content" hidden={!open} className="mt-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <article className="rounded-2xl border border-yellow-300/25 bg-yellow-300/[0.06] p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-yellow-200">
              <Flame className="h-4 w-4" aria-hidden />
              Palpite mais ousado que {live ? 'está acertando' : 'acertou'}
            </h3>
            {bold ? (
              <p className="mt-2 text-sm text-gray-200">
                <strong className="text-white">
                  {bold.userId === currentUserId ? 'Você' : bold.username}
                </strong>{' '}
                cravou <strong className="text-white">{bold.team}</strong> em{' '}
                <strong className="text-white">{bold.position}º</strong>. O
                resto do grupo colocou, em média, em{' '}
                {oneDecimal(bold.othersAverage)}º
                {bold.sameCount === 0
                  ? ', e ninguém mais apostou nessa posição.'
                  : bold.sameCount === 1
                    ? ' (só mais 1 pessoa apostou nessa posição).'
                    : ` (só mais ${bold.sameCount} pessoas apostaram nessa posição).`}
              </p>
            ) : (
              <p className="mt-2 text-sm text-gray-400">
                {table.length === 0
                  ? 'Aparece quando a tabela do campeonato carregar.'
                  : 'Ninguém acertou uma posição longe do palpite do grupo (ainda).'}
              </p>
            )}
            {live && bold && (
              <p className="mt-2 text-[11px] text-gray-400">
                Pela tabela atual: pode mudar até o fim do campeonato.
              </p>
            )}
          </article>

          {isViewerInGroup && (
            <article className="rounded-2xl border border-white/10 bg-black/20 p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-100">
                <Shuffle className="h-4 w-4" aria-hidden />
                Onde você foi do contra
              </h3>
              {consensus.contrarian.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-sm text-gray-200">
                  {consensus.contrarian.map((pick) => (
                    <li key={pick.team}>
                      <strong className="text-white">{pick.team}</strong>: você
                      pôs em{' '}
                      <strong className="text-white">{pick.mine}º</strong>, o
                      grupo em {oneDecimal(pick.othersAverage)}º{' '}
                      <span className="text-gray-400">
                        ({pick.diff < 0 ? 'mais otimista' : 'mais pessimista'})
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-gray-400">
                  Seu palpite ficou perto do grupo em todos os times.
                </p>
              )}
            </article>
          )}
        </div>

        <div>
          <h3 className="mb-1 px-1 text-sm font-bold tracking-wider text-gray-300 uppercase">
            Mapa de calor
          </h3>
          <p className="mb-3 px-1 text-xs text-gray-400">
            Times na ordem do palpite médio. Cada quadrado mostra quantas das{' '}
            {consensus.members} apostas puseram o time naquela posição.
          </p>

          <HeatLegend
            members={consensus.members}
            showMine={isViewerInGroup}
            showReal={table.length > 0}
            live={live}
          />

          <p
            aria-live="polite"
            className="mt-3 min-h-10 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-gray-300"
          >
            {selectedDetail ?? (
              <>
                <span className="sm:hidden">
                  Toque num quadrado para ver o detalhe. Deslize a tabela para o
                  lado para ver as {consensus.size} posições.
                </span>
                <span className="hidden sm:inline">
                  Passe o mouse ou clique num quadrado para ver o detalhe.
                </span>
              </>
            )}
          </p>

          <div className="mt-2 [scrollbar-color:rgba(255,255,255,0.2)_transparent] overflow-x-auto overscroll-x-contain rounded-2xl border border-white/10 bg-black/20">
            <table className="w-max border-separate border-spacing-0.5 p-1 text-xs">
              <caption className="sr-only">
                Quantas apostas puseram cada time em cada posição
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-10 bg-[#171717] px-2 py-1 text-left font-semibold text-gray-400"
                  >
                    Time · média
                  </th>
                  {positions.map((position) => (
                    <th
                      key={position}
                      scope="col"
                      className="w-8 text-center font-semibold text-gray-500 tabular-nums sm:w-9"
                    >
                      {position}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {consensus.teams.map((team) => (
                  <HeatRow
                    key={team.team}
                    team={team}
                    members={consensus.members}
                    shield={shieldOf.get(team.team)}
                    selectedPosition={
                      selected?.team === team.team ? selected.position : null
                    }
                    onSelect={(position) =>
                      setSelected((current) =>
                        current?.team === team.team &&
                        current.position === position
                          ? null
                          : { team: team.team, position }
                      )
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  )
}

/** What one cell means, in words (tooltip, screen reader and tap detail). */
function cellLabel(
  team: ConsensusTeam,
  position: number,
  members: number,
  live = true
) {
  const count = team.counts[position - 1] ?? 0
  return [
    `${team.team} em ${position}º: ${count} de ${members} ${members === 1 ? 'aposta' : 'apostas'}`,
    team.mine === position ? 'seu palpite' : null,
    team.real === position
      ? live
        ? 'posição atual na tabela'
        : 'posição final na tabela'
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function HeatRow({
  team,
  members,
  shield,
  selectedPosition,
  onSelect,
}: {
  team: ConsensusTeam
  members: number
  shield?: string
  selectedPosition: number | null
  onSelect: (position: number) => void
}) {
  return (
    <tr>
      <th
        scope="row"
        className="sticky left-0 z-10 bg-[#171717] px-2 py-0.5 text-left font-medium"
      >
        <span className="flex w-28 items-center gap-1.5 sm:w-44 sm:gap-2">
          <TeamCrest
            src={shield}
            name={team.team}
            size={18}
            className="hidden sm:block"
          />
          <span className="min-w-0 flex-1 truncate text-gray-100">
            {team.team}
          </span>
          <span className="text-gray-400 tabular-nums">
            {oneDecimal(team.average)}
          </span>
        </span>
      </th>
      {team.counts.map((count, index) => {
        const position = index + 1
        const alpha = heatAlpha(count, members)
        const mine = team.mine === position
        const real = team.real === position
        const label = cellLabel(team, position, members)
        const isSelected = selectedPosition === position
        return (
          <td
            key={position}
            style={
              count > 0
                ? { backgroundColor: `rgba(${HEAT_RGB}, ${alpha})` }
                : undefined
            }
            className={cn(
              'relative h-8 w-8 rounded-md p-0 text-center text-[10px] font-bold tabular-nums sm:w-9',
              count === 0 && 'bg-white/[0.03]',
              alpha > 0.55 ? 'text-primary-900' : 'text-gray-100',
              mine && 'ring-2 ring-white ring-inset',
              isSelected && 'outline-2 outline-offset-1 outline-yellow-300'
            )}
          >
            <button
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={isSelected}
              onClick={() => onSelect(position)}
              className="grid h-full w-full place-items-center rounded-md"
            >
              {count > 0 ? count : ''}
            </button>
            {real && (
              <span
                aria-hidden
                className="pointer-events-none absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-yellow-300 ring-1 ring-black/60"
              />
            )}
          </td>
        )
      })}
    </tr>
  )
}

function HeatLegend({
  members,
  showMine,
  showReal,
  live,
}: {
  members: number
  showMine: boolean
  showReal: boolean
  live: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-[11px] text-gray-400">
      <span className="flex items-center gap-2">
        1 aposta
        <span
          aria-hidden
          className="h-3 w-24 rounded-sm"
          style={{
            background: `linear-gradient(to right, rgba(${HEAT_RGB}, ${heatAlpha(1, members)}), rgba(${HEAT_RGB}, 1))`,
          }}
        />
        todas ({members})
      </span>
      {showMine && (
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="h-3.5 w-3.5 rounded-sm ring-2 ring-white ring-inset"
          />
          Seu palpite
        </span>
      )}
      {showReal && (
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="h-2 w-2 rounded-full bg-yellow-300 ring-1 ring-black/60"
          />
          {live ? 'Posição atual na tabela' : 'Posição final na tabela'}
        </span>
      )}
    </div>
  )
}
