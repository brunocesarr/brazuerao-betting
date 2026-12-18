import {
  findScore,
  formatPts,
  initialsOf,
  isChampionRule,
  rankBadgeClass,
} from '@/components/leaderboard/leaderboard-ui'
import { getRuleMeta } from '@/components/rules/rules.utils'
import { useLeaderboardSeason } from '@/lib/contexts/LeaderboardContext'
import { cn } from '@/lib/utils'
import type { LeaderboardEntry } from '@/types/domain'
import type {
  LeaderboardColumnRule,
  LeaderboardRowProps,
} from '@/types/leaderboard.types'
import { leaderboardDetailsHref } from '@/utils/leaderboard-details.utils'
import { Check, ChevronDown, Edit2, Eye, X } from 'lucide-react'
import Link from 'next/link'
import { memo } from 'react'
import { LeaderboardExpandedDetails } from './LeaderboardExpandedDetails'

function RuleCell({
  entry,
  rule,
}: {
  entry: LeaderboardEntry
  rule: LeaderboardColumnRule
}) {
  const score = findScore(entry, rule.id)

  if (isChampionRule(rule.ruleType)) {
    const hit = (score?.score ?? 0) > 0
    return (
      <div className="flex justify-center">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
            hit
              ? 'bg-yellow-400/15 text-yellow-200'
              : 'bg-white/5 text-gray-500'
          )}
        >
          {hit ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <X className="h-3.5 w-3.5" />
          )}
          {hit ? 'Sim' : 'Não'}
        </span>
      </div>
    )
  }

  return (
    <div className="text-center">
      <p className="text-base font-bold text-white tabular-nums">
        {score?.teams.length ?? 0}
      </p>
      <p className="text-[11px] text-gray-500 tabular-nums">
        {formatPts(score?.score ?? 0)}
      </p>
    </div>
  )
}

function RuleChip({
  entry,
  rule,
}: {
  entry: LeaderboardEntry
  rule: LeaderboardColumnRule
}) {
  const meta = getRuleMeta(rule.ruleType)
  const Icon = meta.icon
  const score = findScore(entry, rule.id)
  const champion = isChampionRule(rule.ruleType)
  const hit = (score?.score ?? 0) > 0

  return (
    <span
      title={`${rule.description}: ${formatPts(score?.score ?? 0)}`}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold',
        meta.accent
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      <span className="tabular-nums">
        {champion ? (hit ? '✓' : '✗') : (score?.teams.length ?? 0)}
      </span>
    </span>
  )
}

function LeaderboardTableRowComponent({
  entry,
  isExpanded,
  isCurrentUser,
  isExpired,
  selectedGroup,
  columns,
  gridTemplate,
  leaderScore,
  onToggle,
  getRuleByRuleId,
}: LeaderboardRowProps) {
  const season = useLeaderboardSeason()
  const detailsHref = leaderboardDetailsHref(
    entry.userId,
    selectedGroup,
    season
  )
  const gap = Math.max(0, leaderScore - entry.totalScore)
  const canEdit = isCurrentUser && !isExpired
  const editHref = `/betting?groupId=${encodeURIComponent(selectedGroup)}`

  const rank = (
    <span
      className={cn(
        'grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-black tabular-nums',
        rankBadgeClass(entry.position)
      )}
      aria-label={`${entry.position}º lugar`}
    >
      {entry.position}
    </span>
  )

  const player = (
    <div className="flex min-w-0 items-center gap-3">
      {rank}
      <span className="bg-primary-600/30 text-primary-100 hidden h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold sm:grid">
        {initialsOf(entry.username)}
      </span>
      <div className="min-w-0">
        <p className="truncate font-semibold text-white">{entry.username}</p>
        {isCurrentUser ? (
          <span className="text-primary-200 text-[11px] font-semibold">
            Você
          </span>
        ) : (
          <span className="text-[11px] text-gray-500">
            {gap === 0 ? 'na liderança' : `-${formatPts(gap)} do líder`}
          </span>
        )}
      </div>
    </div>
  )

  const actionClass =
    'grid h-9 w-9 place-items-center rounded-lg text-gray-400 transition-colors hover:bg-white/10 hover:text-white'

  return (
    <li
      id={`lb-row-${entry.userId}`}
      className={cn(
        'scroll-mt-28 overflow-hidden rounded-2xl border transition-colors',
        isCurrentUser
          ? 'border-primary-400/50 bg-primary-500/[0.08] ring-primary-400/30 ring-1'
          : 'border-white/10 bg-black/20 hover:border-white/20'
      )}
    >
      {/* Desktop */}
      <div
        className="hidden items-center gap-3 px-4 py-3 lg:grid"
        style={{ gridTemplateColumns: gridTemplate }}
      >
        {player}
        {columns.map((rule) => (
          <RuleCell key={rule.id} entry={entry} rule={rule} />
        ))}
        <div className="text-right">
          <p className="text-primary-100 text-2xl leading-none font-black tabular-nums">
            {entry.totalScore}
          </p>
          <p className="text-[11px] text-gray-500">pts</p>
        </div>
        <div className="flex items-center justify-end gap-1">
          <Link href={detailsHref} className={actionClass} title="Ver detalhes">
            <Eye className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => onToggle(entry.userId)}
            className={actionClass}
            aria-label={isExpanded ? 'Recolher detalhes' : 'Expandir detalhes'}
            aria-expanded={isExpanded}
          >
            <ChevronDown
              className={cn(
                'h-4 w-4 transition-transform',
                isExpanded && 'rotate-180'
              )}
            />
          </button>
          {canEdit && (
            <Link
              href={editHref}
              className="text-primary-200 hover:bg-primary-500/15 grid h-9 w-9 place-items-center rounded-lg transition-colors"
              title="Editar previsões"
            >
              <Edit2 className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      {/* Mobile: compact row; tap anywhere on it to see the details */}
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => onToggle(entry.userId)}
          aria-expanded={isExpanded}
          aria-label={`${entry.username}, ${entry.position}º lugar, ${entry.totalScore} pontos. ${isExpanded ? 'Recolher' : 'Ver acertos'}`}
          className="block min-h-14 w-full p-3 text-left"
        >
          <span className="flex items-center justify-between gap-3">
            {player}
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-right">
                <span className="text-primary-100 block text-2xl leading-none font-black tabular-nums">
                  {entry.totalScore}
                </span>
                <span className="block text-[11px] text-gray-500">pts</span>
              </span>
              <ChevronDown
                className={cn(
                  'h-4 w-4 text-gray-500 transition-transform',
                  isExpanded && 'rotate-180'
                )}
              />
            </span>
          </span>

          {columns.length > 0 && (
            <span className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
              {columns.map((rule) => (
                <RuleChip key={rule.id} entry={entry} rule={rule} />
              ))}
            </span>
          )}
        </button>

        {isExpanded && (
          <div className="flex gap-2 px-3 pb-3">
            <Link
              href={detailsHref}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-gray-200 hover:bg-white/10"
            >
              <Eye className="h-4 w-4" />
              Detalhes
            </Link>
            {canEdit && (
              <Link
                href={editHref}
                className="btn-primary min-h-11 flex-1 rounded-xl px-3 py-2 text-xs"
              >
                <Edit2 className="h-4 w-4" />
                Editar
              </Link>
            )}
          </div>
        )}
      </div>

      {isExpanded && (
        <LeaderboardExpandedDetails
          entry={entry}
          getRuleByRuleId={getRuleByRuleId}
          showPredictions={isExpired || isCurrentUser}
        />
      )}
    </li>
  )
}

export const LeaderboardTableRow = memo(LeaderboardTableRowComponent)
