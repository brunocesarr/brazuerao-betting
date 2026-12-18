import { RuleTypeEnum } from '@/constants/constants'
import { type TeamPositionAPIResponse } from '@/types/api'
import { type ScoreEntry } from '@/types/domain'
import { withoutSpecialEntries } from '@/utils/special-rules.utils'
import { normalizeTeamName } from '@/utils/team-name.utils'

export interface ComparisonRow {
  /** Row position (1-based): the bet's position and the table's position. */
  position: number
  /** Team the user put at this position. */
  predicted: string | null
  /** Shield of the predicted team, from the final table. */
  predictedShield?: string
  /** Where the predicted team actually finished (null if it did not play). */
  finishedAt: number | null
  /** finishedAt - position: negative = finished higher than predicted. */
  delta: number | null
  /** Points this team earned (all rules), taken from the frozen score. */
  points: number
  /** First rule that scored the team. */
  ruleId: string | null
  /** Every rule that scored the team (more than one with cumulative rules). */
  ruleIds: string[]
  /** Team that actually finished at this position. */
  actual: TeamPositionAPIResponse | null
}

export interface ComparisonSummary {
  /** Exact positions as that season's rules counted them. */
  exact: number
  /** Teams that earned points under any rule. */
  scoredTeams: number
  /** Sum of the rows: always equals the entry's total score. */
  points: number
}

/**
 * Lines a bet up against the final table, row by row. Points come from the
 * score already computed (never re-scored here), so the page shows exactly
 * what was frozen. With `ruleTypeOf`, `summary.exact` counts the teams the
 * exact-position rule scored (in 2026 a correct champion counts only as
 * champion; in legacy seasons also as exact position).
 */
export function buildComparison(
  predictions: string[],
  table: TeamPositionAPIResponse[],
  score: ScoreEntry[],
  ruleTypeOf?: (ruleId: string) => string | undefined
): { rows: ComparisonRow[]; summary: ComparisonSummary } {
  const byName = new Map(
    table.map((team) => [normalizeTeamName(team.name), team])
  )
  const byPosition = new Map(table.map((team) => [team.position, team]))

  // Team -> rules that scored it. Every team in one entry earned the same
  // points, so points per team = entry score / teams scored.
  const scoredBy = new Map<string, { ruleIds: string[]; points: number }>()
  // Extra rules (bonus, kamikaze) are not about this ranking's positions.
  withoutSpecialEntries(score).forEach((entry) => {
    if (entry.teams.length === 0) return
    const points = entry.score / entry.teams.length
    entry.teams.forEach((team) => {
      const key = normalizeTeamName(team)
      const current = scoredBy.get(key) ?? { ruleIds: [], points: 0 }
      current.ruleIds.push(entry.ruleId)
      current.points += points
      scoredBy.set(key, current)
    })
  })

  const size = Math.max(predictions.length, table.length)
  const rows: ComparisonRow[] = Array.from({ length: size }, (_, index) => {
    const position = index + 1
    const predicted = predictions[index] ?? null
    const key = predicted ? normalizeTeamName(predicted) : null
    const finalTeam = key ? byName.get(key) : undefined
    const finishedAt = finalTeam?.position ?? null
    const scored = key ? scoredBy.get(key) : undefined

    return {
      position,
      predicted,
      predictedShield: finalTeam?.shield,
      finishedAt,
      delta: finishedAt === null ? null : finishedAt - position,
      points: scored?.points ?? 0,
      ruleId: scored?.ruleIds[0] ?? null,
      ruleIds: scored?.ruleIds ?? [],
      actual: byPosition.get(position) ?? null,
    }
  })

  const isExact = (row: ComparisonRow) =>
    ruleTypeOf
      ? row.ruleIds.some((id) => ruleTypeOf(id) === RuleTypeEnum.position)
      : row.delta === 0

  return {
    rows,
    summary: {
      exact: rows.filter(isExact).length,
      scoredTeams: rows.filter((row) => row.points > 0).length,
      points: rows.reduce((total, row) => total + row.points, 0),
    },
  }
}
