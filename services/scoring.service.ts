import { RuleTypeEnum } from '@/constants/constants'
import {
  type ScoreEntryAPIResponse,
  type TeamPositionAPIResponse,
} from '@/types/api'
import { type BetRuleDBModel } from '@/types/entities'
import { normalizeTeamName } from '@/utils/team-name.utils'

/**
 * Scoring service - handles prediction scoring logic (pure, server-side).
 *
 * Team names are compared with `normalizeTeamName` (accent/case/whitespace
 * insensitive), the same rule the API uses to validate bets, so a bet the
 * API accepted always scores. Scored teams are reported with the official
 * name from the league table.
 */

type Range = { rangeStart: number; rangeEnd: number }

interface RuleScoreResult {
  ruleId: string
  scoredTeams: string[]
}

/**
 * Keeps valid ranges only, clamped to the table size: a rule written for 20
 * teams never breaks (or scores phantom positions) with another table size.
 * Inverted or non-numeric ranges are ignored.
 */
export function sanitizeRanges(
  ranges: Range[] | undefined | null,
  tableSize: number
): Range[] {
  if (!Array.isArray(ranges)) return []

  return ranges.flatMap((range) => {
    const start = Math.max(1, Math.trunc(Number(range?.rangeStart)))
    const end = Math.min(tableSize, Math.trunc(Number(range?.rangeEnd)))
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
      return []
    }
    return [{ rangeStart: start, rangeEnd: end }]
  })
}

const inRange = (team: TeamPositionAPIResponse, range: Range) =>
  team.position >= range.rangeStart && team.position <= range.rangeEnd

const keyOf = (team: TeamPositionAPIResponse) => normalizeTeamName(team.name)

/**
 * Teams that match one rule. `predicted` holds normalized names.
 * A Set guarantees a team scores at most once per rule, even when the
 * rule's ranges overlap.
 */
function scoreByRule(
  rule: BetRuleDBModel,
  predicted: string[],
  table: TeamPositionAPIResponse[]
): RuleScoreResult {
  const scored = new Set<string>()

  switch (rule.ruleType) {
    case RuleTypeEnum.champion: {
      const champion = table.find((team) => team.position === 1)
      if (champion && predicted[0] === keyOf(champion)) {
        scored.add(champion.name)
      }
      break
    }

    case RuleTypeEnum.position: {
      // With ranges, only those positions count; without, the whole table.
      const ranges = Array.isArray(rule.ranges)
        ? sanitizeRanges(rule.ranges, table.length)
        : null

      table.forEach((team) => {
        if (ranges && !ranges.some((range) => inRange(team, range))) return
        if (predicted[team.position - 1] === keyOf(team)) {
          scored.add(team.name)
        }
      })
      break
    }

    case RuleTypeEnum.zone: {
      sanitizeRanges(rule.ranges, table.length).forEach((range) => {
        const predictedInRange = new Set(
          predicted.slice(range.rangeStart - 1, range.rangeEnd)
        )
        table.forEach((team) => {
          if (inRange(team, range) && predictedInRange.has(keyOf(team))) {
            scored.add(team.name)
          }
        })
      })
      break
    }
  }

  // Array.from instead of spreading: works with the es5 tsconfig target.
  return { ruleId: rule.id, scoredTeams: Array.from(scored) }
}

/**
 * Calculates final scores. Rules run in priority order and each team scores
 * only once, in the first rule it matches, unless that rule is `cumulative`
 * (its teams may also score in later rules). The `rules` argument is never
 * mutated; the result follows priority order.
 */
export function calculateScore(
  predictions: string[],
  rules: BetRuleDBModel[],
  table: TeamPositionAPIResponse[]
): ScoreEntryAPIResponse[] {
  const predicted = predictions.map(normalizeTeamName)
  const ordered = [...rules].sort((a, b) => a.priority - b.priority)
  const alreadyScored = new Set<string>()

  return ordered.map((rule) => {
    const { scoredTeams } = scoreByRule(rule, predicted, table)

    const uniqueTeams = scoredTeams.filter(
      (team) => !alreadyScored.has(normalizeTeamName(team))
    )
    if (!rule.cumulative) {
      uniqueTeams.forEach((team) => alreadyScored.add(normalizeTeamName(team)))
    }

    return {
      ruleId: rule.id,
      score: uniqueTeams.length * rule.points,
      teams: uniqueTeams,
    }
  })
}
