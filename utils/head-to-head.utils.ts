import { normalizeTeamName } from '@/utils/team-name.utils'

export interface HeadToHeadRow {
  position: number
  a: string | null
  b: string | null
  /** Both put the same team at this position. */
  same: boolean
}

export interface TeamGap {
  team: string
  posA: number
  posB: number
  /** posB - posA: positive = B put the team lower than A. */
  diff: number
}

export interface HeadToHead {
  rows: HeadToHeadRow[]
  /** Positions where both chose the same team. */
  samePositions: number
  /** Average distance between the two positions of a team (teams in both). */
  avgDistance: number
  /** Teams the two disagree on most, biggest gap first. */
  biggestGaps: TeamGap[]
}

/** Compares two bets position by position. Pure; lock rules live elsewhere. */
export function buildHeadToHead(
  a: string[],
  b: string[],
  gapsToShow = 3
): HeadToHead {
  const length = Math.max(a.length, b.length)
  const rows: HeadToHeadRow[] = Array.from({ length }, (_, index) => {
    const teamA = a[index] ?? null
    const teamB = b[index] ?? null
    return {
      position: index + 1,
      a: teamA,
      b: teamB,
      same:
        teamA !== null &&
        teamB !== null &&
        normalizeTeamName(teamA) === normalizeTeamName(teamB),
    }
  })

  const posB = new Map(b.map((team, i) => [normalizeTeamName(team), i + 1]))
  const gaps: TeamGap[] = a.flatMap((team, i) => {
    const other = posB.get(normalizeTeamName(team))
    return other === undefined
      ? []
      : [{ team, posA: i + 1, posB: other, diff: other - (i + 1) }]
  })

  const total = gaps.reduce((sum, gap) => sum + Math.abs(gap.diff), 0)

  return {
    rows,
    samePositions: rows.filter((row) => row.same).length,
    avgDistance: gaps.length ? Math.round((total / gaps.length) * 10) / 10 : 0,
    biggestGaps: gaps
      .filter((gap) => gap.diff !== 0)
      .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff) || x.posA - y.posA)
      .slice(0, gapsToShow),
  }
}
