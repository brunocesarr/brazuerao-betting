import {
  formatPts,
  isChampionRule,
} from '@/components/leaderboard/leaderboard-ui'
import SpecialLines from '@/components/leaderboard/SpecialLines'
import { getRuleMeta } from '@/components/rules/rules.utils'
import {
  useLeaderboardSeason,
  useRefreshLeaderboard,
} from '@/lib/contexts/LeaderboardContext'
import { cn } from '@/lib/utils'
import type { LeaderboardEntry, RuleBet } from '@/types'
import { normalizeTeamName } from '@/utils/team-name.utils'
import { Check, EyeOff, ListOrdered, X } from 'lucide-react'

interface LeaderboardExpandedDetailsProps {
  entry: LeaderboardEntry
  getRuleByRuleId: (ruleId: string) => RuleBet | undefined
  /**
   * Full prediction list. Only after the deadline (or for the owner),
   * so nobody copies someone else's bet while betting is open.
   */
  showPredictions?: boolean
}

export const LeaderboardExpandedDetails = ({
  entry,
  getRuleByRuleId,
  showPredictions = false,
}: LeaderboardExpandedDetailsProps) => {
  const season = useLeaderboardSeason()
  const refresh = useRefreshLeaderboard()
  const sections = entry.score
    .map((scoreEntry) => {
      const rule = getRuleByRuleId(scoreEntry.ruleId)
      if (!rule) return null
      return { rule, score: scoreEntry.score, teams: scoreEntry.teams }
    })
    .filter((section): section is NonNullable<typeof section> => !!section)
    .sort((a, b) => a.rule.priority - b.rule.priority)

  const hitTeams = new Set(
    sections
      .filter((section) => section.score > 0)
      .flatMap((section) => section.teams.map(normalizeTeamName))
  )

  return (
    <div className="min-w-0 border-t border-white/10 bg-black/30 px-3 py-4 sm:px-4 lg:px-5">
      {sections.length === 0 ? (
        <p className="py-4 text-center text-sm text-gray-500 italic">
          Nenhuma aposta registrada
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {sections.map(({ rule, score, teams }) => {
            const meta = getRuleMeta(rule.ruleType)
            const Icon = meta.icon
            const champion = isChampionRule(rule.ruleType)
            const hit = score > 0

            return (
              <li
                key={rule.id}
                className="min-w-0 rounded-2xl border border-white/10 bg-[#141414] p-3"
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <p className="flex min-w-0 flex-1 items-start gap-2 text-sm font-semibold text-gray-200">
                    <span
                      className={cn(
                        'grid h-7 w-7 shrink-0 place-items-center rounded-lg border',
                        meta.accent
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span
                      className="line-clamp-2 min-w-0 pt-1 leading-snug break-words"
                      title={rule.description}
                    >
                      {rule.description}
                    </span>
                  </p>
                  {champion ? (
                    <span
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
                        hit
                          ? 'bg-yellow-400/15 text-yellow-200'
                          : 'bg-white/5 text-gray-500'
                      )}
                    >
                      {hit ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <X className="h-3 w-3" />
                      )}
                      {hit ? 'Acertou' : 'Errou'}
                    </span>
                  ) : (
                    <span className="bg-primary-500/15 text-primary-200 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
                      +{formatPts(score)}
                    </span>
                  )}
                </div>

                {teams.length === 0 ? (
                  <p className="text-xs text-gray-500 italic">Nenhum acerto</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {teams.map((team, idx) => (
                      <span
                        key={`${team}-${idx}`}
                        className={cn(
                          'max-w-full truncate rounded-md px-2 py-0.5 text-xs font-medium',
                          champion
                            ? 'bg-yellow-400/15 text-yellow-100'
                            : 'bg-white/10 text-gray-200'
                        )}
                      >
                        {champion && '🏆 '}
                        {team}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {/* Extra rules: bonus favorite team and kamikaze */}
      {season !== null && entry.special && (
        <SpecialLines
          userId={entry.userId}
          groupId={entry.groupId}
          season={season}
          final={entry.special.final}
          lines={entry.special.lines}
          onChanged={refresh}
        />
      )}

      {/* Full prediction */}
      {entry.predictions?.length > 0 &&
        (showPredictions ? (
          <div className="mt-4">
            <p className="mb-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
              <ListOrdered className="text-primary-300 h-3.5 w-3.5 shrink-0" />
              Palpite completo
              <span className="font-normal text-gray-500 normal-case">
                · acertos em destaque
              </span>
            </p>
            <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-5">
              {entry.predictions.map((team, index) => {
                const hit = hitTeams.has(normalizeTeamName(team))
                return (
                  <li
                    key={`${team}-${index}`}
                    className={cn(
                      'flex min-w-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-xs',
                      hit
                        ? 'border-primary-400/40 bg-primary-500/10 text-white'
                        : 'border-white/5 bg-white/[0.02] text-gray-400'
                    )}
                  >
                    <span className="w-5 shrink-0 text-right font-bold text-gray-500 tabular-nums">
                      {index + 1}
                    </span>
                    <span className="min-w-0 truncate" title={team}>
                      {team}
                    </span>
                  </li>
                )
              })}
            </ol>
          </div>
        ) : (
          <p className="mt-4 flex items-start gap-1.5 text-xs text-gray-500">
            <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />O palpite completo
            fica visível após o encerramento das apostas.
          </p>
        ))}
    </div>
  )
}
