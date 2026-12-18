import { normalizeTeamName } from '@/utils/team-name.utils'

export interface RecapPick {
  team: string
  predicted: number
  finishedAt: number
  /** finishedAt - predicted. */
  delta: number
}

export interface Recap {
  exactCount: number
  best: RecapPick | null
  worst: RecapPick | null
}

/**
 * Highlights of a bet against the final table: the best pick (an exact hit,
 * preferring the highest position; otherwise the closest miss) and the worst
 * (the biggest miss). Teams absent from the final table are ignored.
 */
export function buildRecap(
  predictions: string[],
  finalTable: { name: string; position: number }[]
): Recap {
  const finished = new Map(
    finalTable.map((row) => [normalizeTeamName(row.name), row.position])
  )

  const picks: RecapPick[] = predictions.flatMap((team, index) => {
    const finishedAt = finished.get(normalizeTeamName(team))
    if (finishedAt === undefined) return []
    const predicted = index + 1
    return [{ team, predicted, finishedAt, delta: finishedAt - predicted }]
  })

  if (picks.length === 0) return { exactCount: 0, best: null, worst: null }

  const exact = picks.filter((p) => p.delta === 0)
  const best =
    [...picks].sort(
      (a, b) =>
        Math.abs(a.delta) - Math.abs(b.delta) || a.predicted - b.predicted
    )[0] ?? null
  const worst =
    [...picks].sort(
      (a, b) =>
        Math.abs(b.delta) - Math.abs(a.delta) || a.predicted - b.predicted
    )[0] ?? null

  return { exactCount: exact.length, best, worst }
}
