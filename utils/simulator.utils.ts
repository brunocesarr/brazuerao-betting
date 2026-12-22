import { calculateScore } from '@/services/scoring.service'
import {
  type ScoreEntryAPIResponse,
  type SeasonRuleAPIResponse,
  type TeamPositionAPIResponse,
} from '@/types/api'
import { type BetRuleDBModel } from '@/types/entities'
import { rankLeaderboard } from '@/utils/ranking.utils'

/**
 * "What if…?" simulator: the group ranking against a table the user
 * rearranged. Pure and browser-safe: it runs the same `calculateScore` and
 * `rankLeaderboard` as the API, so the real table reproduces the live
 * ranking exactly (standard rules; bonus and kamikaze are left out).
 */

export interface SimulatorEntry {
  userId: string
  username: string
  predictions: string[]
}

export interface SimulationRow {
  userId: string
  username: string
  /** Position and points with the rearranged table. */
  position: number
  total: number
  /** Position and points with the real table. */
  realPosition: number
  realTotal: number
  /** Positions gained (+) or lost (-) compared to the real table. */
  move: number
}

/** Season rules as `calculateScore` takes them (the extra fields are unused). */
export const toScoringRules = (
  rules: SeasonRuleAPIResponse[]
): BetRuleDBModel[] =>
  rules.map((rule) => ({
    ...rule,
    isActive: true,
    createdAt: new Date(0),
  }))

/**
 * The real table in another order: `order` lists team names top to bottom.
 * Names not in the table are ignored; teams missing from `order` keep
 * their relative order at the bottom, so the result is always the full table.
 */
export function tableFromOrder(
  table: TeamPositionAPIResponse[],
  order: string[]
): TeamPositionAPIResponse[] {
  const byName = new Map(table.map((team) => [team.name, team]))
  const picked = order.flatMap((name) => {
    const team = byName.get(name)
    if (!team) return []
    byName.delete(name)
    return [team]
  })
  const rest = [...table]
    .sort((a, b) => a.position - b.position)
    .filter((team) => byName.has(team.name))

  return [...picked, ...rest].map((team, index) => ({
    ...team,
    position: index + 1,
  }))
}

const scoreAll = (
  entries: SimulatorEntry[],
  rules: BetRuleDBModel[],
  table: TeamPositionAPIResponse[]
) =>
  rankLeaderboard(
    entries.map((entry) => {
      const score: ScoreEntryAPIResponse[] = calculateScore(
        entry.predictions,
        rules,
        table
      )
      return {
        userId: entry.userId,
        username: entry.username,
        score,
        totalScore: score.reduce((sum, item) => sum + item.score, 0),
      }
    })
  )

/**
 * Ranks every bet against the real and the simulated table. Rows follow the
 * simulated order. Members without a bet are left out.
 */
export function simulateRanking(
  entries: SimulatorEntry[],
  rules: SeasonRuleAPIResponse[],
  realTable: TeamPositionAPIResponse[],
  simulatedTable: TeamPositionAPIResponse[]
): SimulationRow[] {
  const withBets = entries.filter((entry) => entry.predictions.length > 0)
  const scoringRules = toScoringRules(rules)

  const real = new Map(
    scoreAll(withBets, scoringRules, realTable).map((row) => [row.userId, row])
  )

  return scoreAll(withBets, scoringRules, simulatedTable).map((row) => {
    const before = real.get(row.userId)
    const realPosition = before?.position ?? row.position
    return {
      userId: row.userId,
      username: row.username,
      position: row.position,
      total: row.totalScore,
      realPosition,
      realTotal: before?.totalScore ?? row.totalScore,
      move: realPosition - row.position,
    }
  })
}

/** How many teams sit somewhere else than in the real table. */
export const countMovedTeams = (
  realTable: TeamPositionAPIResponse[],
  simulatedTable: TeamPositionAPIResponse[]
) => {
  const realPosition = new Map(
    realTable.map((team) => [team.name, team.position])
  )
  return simulatedTable.filter(
    (team) => realPosition.get(team.name) !== team.position
  ).length
}
