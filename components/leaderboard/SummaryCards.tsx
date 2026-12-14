import {
  findScore,
  formatPts,
  isChampionRule,
  ordinal,
} from '@/components/leaderboard/leaderboard-ui'
import { getRuleMeta } from '@/components/rules/rules.utils'
import { cn } from '@/lib/utils'
import type { LeaderboardEntry, ScoreEntry } from '@/types/domain'
import type { LeaderboardColumnRule } from '@/types/leaderboard.types'
import { Crown, TrendingUp } from 'lucide-react'

interface SummaryCardsProps {
  stats: ScoreEntry[]
  /** Rules of the group in the season being viewed. */
  rules: LeaderboardColumnRule[]
  entry?: LeaderboardEntry
  leader?: LeaderboardEntry
  participants?: number
}

export const SummaryCards = ({
  stats,
  rules,
  entry,
  leader,
  participants,
}: SummaryCardsProps) => {
  const totalScore =
    entry?.totalScore ?? stats.reduce((total, item) => total + item.score, 0)
  const gap = leader ? Math.max(0, leader.totalScore - totalScore) : 0
  const isLeading = !!entry && entry.position === 1

  return (
    <section
      aria-label="Seu desempenho"
      className="grid gap-3 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]"
    >
      {/* Position + points */}
      <div className="border-primary-400/30 from-primary-700/40 relative overflow-hidden rounded-3xl border bg-gradient-to-br to-[#141414] p-5">
        <div
          aria-hidden
          className="bg-primary-400/20 pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full blur-2xl"
        />
        <p className="text-primary-200 text-[11px] font-semibold tracking-[0.18em] uppercase">
          Seu desempenho
        </p>
        <div className="relative mt-3 flex items-end justify-between gap-4">
          <div>
            <p className="text-5xl leading-none font-black text-white tabular-nums">
              {entry ? ordinal(entry.position) : '—'}
            </p>
            {participants ? (
              <p className="mt-1 text-xs text-gray-400">
                de {participants} jogadores
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-primary-100 text-4xl leading-none font-black tabular-nums">
              {totalScore}
            </p>
            <p className="mt-1 text-xs text-gray-400">pontos</p>
          </div>
        </div>
        <p
          className={cn(
            'relative mt-4 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold',
            isLeading
              ? 'bg-yellow-400/15 text-yellow-100'
              : 'bg-black/30 text-gray-200'
          )}
        >
          {isLeading ? (
            <>
              <Crown className="h-4 w-4 text-yellow-300" />
              Você lidera o grupo!
            </>
          ) : (
            <>
              <TrendingUp className="text-primary-300 h-4 w-4" />
              {gap === 0
                ? 'Empatado com o líder'
                : `${formatPts(gap)} atrás do líder`}
            </>
          )}
        </p>
      </div>

      {/* Per rule */}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {rules.map((rule) => {
          const meta = getRuleMeta(rule.ruleType)
          const Icon = meta.icon
          const stat =
            stats.find((s) => s.ruleId === rule.id) ??
            (entry ? findScore(entry, rule.id) : undefined)
          const champion = isChampionRule(rule.ruleType)
          const hit = (stat?.score ?? 0) > 0
          const hits = stat?.teams.length ?? 0

          return (
            <li
              key={rule.id}
              className="flex flex-col rounded-2xl border border-white/10 bg-[#141414] p-4"
            >
              <span
                className={cn(
                  'grid h-9 w-9 place-items-center rounded-xl border',
                  meta.accent
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
              <p
                className="mt-3 line-clamp-2 text-xs leading-snug text-gray-400"
                title={rule.description}
              >
                {rule.description}
              </p>
              <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                <p className="text-2xl font-black text-white tabular-nums">
                  {champion ? (hit ? 'Sim' : 'Não') : hits}
                </p>
                <p className="text-primary-200 text-xs font-semibold tabular-nums">
                  +{formatPts(stat?.score ?? 0)}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
