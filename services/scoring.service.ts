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

// ============================================================================
// SPECIAL RULES (per group and season): bonus favorite team and kamikaze
// ============================================================================

/** Synthetic rule ids written after the real rules in a score breakdown. */
export const SPECIAL_BONUS_RULE_ID = 'SPECIAL_BONUS'
export const SPECIAL_KAMIKAZE_RULE_ID = 'SPECIAL_KAMIKAZE'

export interface SpecialPickInput {
  kind: 'BONUS' | 'KAMIKAZE'
  team: string
  position: number
  /** A DENIED bonus pick scores 0 (kamikaze is never audited). */
  status: 'ACTIVE' | 'DENIED'
}

/** Which extra rules a group runs in a season, and how they are tuned. */
export interface SpecialRuleFlags {
  bonus: boolean
  kamikaze: boolean
  /** Points a correct bonus pays; null/undefined = automatic. */
  bonusPoints?: number | null
  /** A correct kamikaze is worth this many times the position's points. */
  kamikazeMultiplier?: number
  /** Points a wrong kamikaze costs; null/undefined = automatic. */
  kamikazePenalty?: number | null
}

export const DEFAULT_KAMIKAZE_MULTIPLIER = 3

/**
 * Highest point value among the rules + 1: the automatic amount of a correct
 * bonus and of a wrong kamikaze (3 + 1 = 4 with the default rules). Read from
 * the season's frozen rules, so it never depends on today's rule table.
 */
export function specialRulePoints(rules: BetRuleDBModel[]): number {
  return Math.max(0, ...rules.map((rule) => rule.points)) + 1
}

/** The numbers actually in force: customized values over the automatic ones. */
export function resolveSpecialAmounts(
  rules: BetRuleDBModel[],
  flags: Pick<
    SpecialRuleFlags,
    'bonusPoints' | 'kamikazeMultiplier' | 'kamikazePenalty'
  > = {}
) {
  const automatic = specialRulePoints(rules)
  return {
    bonusPoints: flags.bonusPoints ?? automatic,
    kamikazeMultiplier: flags.kamikazeMultiplier ?? DEFAULT_KAMIKAZE_MULTIPLIER,
    kamikazePenalty: flags.kamikazePenalty ?? automatic,
  }
}

/**
 * Points one team earns from an exact hit at its position under the
 * standard rules (champion, exact position; zones do not count): 3 for the
 * champion, 2 for another position with the default rules.
 */
function exactHitPoints(
  team: TeamPositionAPIResponse,
  rules: BetRuleDBModel[],
  table: TeamPositionAPIResponse[]
): number {
  const perfect = calculateScore(
    table.map((entry) => entry.name),
    rules,
    table
  )
  const exactRuleIds = new Set(
    rules
      .filter((rule) => rule.ruleType !== RuleTypeEnum.zone)
      .map((rule) => rule.id)
  )
  const pointsById = new Map(rules.map((rule) => [rule.id, rule.points]))

  return perfect
    .filter((entry) => exactRuleIds.has(entry.ruleId))
    .filter((entry) => entry.teams.some((name) => name === team.name))
    .reduce((total, entry) => total + (pointsById.get(entry.ruleId) ?? 0), 0)
}

/**
 * Score of the extra rules, to be added to the standard score.
 * - Bonus: favorite team + final position. Right: +bonusPoints (automatic:
 *   highest rule + 1).
 * - Kamikaze: an ADDITIONAL delta, always applied on top of the standard
 *   score whatever the main ranking says. Right: +(multiplier - 1)x the
 *   points that exact hit pays (with the default multiplier 3 and the
 *   standard 1x when the main ranking also has the team there, the position
 *   is worth 3x); wrong: -kamikazePenalty (automatic: highest rule + 1).
 * "Right" is the exact position only. Picks of a disabled rule are ignored
 * (kept in the database so turning the rule back on restores them), and no
 * entry is returned for a rule without a pick. Pure and independent of the
 * main ranking.
 */
export function calculateSpecialScore(
  picks: SpecialPickInput[],
  flags: SpecialRuleFlags,
  rules: BetRuleDBModel[],
  table: TeamPositionAPIResponse[]
): ScoreEntryAPIResponse[] {
  const entries: ScoreEntryAPIResponse[] = []
  const { bonusPoints, kamikazeMultiplier, kamikazePenalty } =
    resolveSpecialAmounts(rules, flags)

  const hitOf = (pick: SpecialPickInput) => {
    const team = table.find((entry) => entry.position === pick.position)
    return team && normalizeTeamName(pick.team) === keyOf(team) ? team : null
  }

  const bonus = flags.bonus
    ? picks.find((pick) => pick.kind === 'BONUS')
    : undefined
  if (bonus) {
    const hit = bonus.status === 'ACTIVE' ? hitOf(bonus) : null
    entries.push({
      ruleId: SPECIAL_BONUS_RULE_ID,
      score: hit ? bonusPoints : 0,
      teams: hit ? [hit.name] : [],
    })
  }

  const kamikaze = flags.kamikaze
    ? picks.find((pick) => pick.kind === 'KAMIKAZE')
    : undefined
  if (kamikaze) {
    const hit = hitOf(kamikaze)
    entries.push({
      ruleId: SPECIAL_KAMIKAZE_RULE_ID,
      score: hit
        ? (kamikazeMultiplier - 1) * exactHitPoints(hit, rules, table)
        : -kamikazePenalty,
      teams: hit ? [hit.name] : [],
    })
  }

  return entries
}
