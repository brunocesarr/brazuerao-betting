import { type TeamPositionAPIResponse } from '@/types/api'
import { normalizeTeamName } from '@/utils/team-name.utils'

/**
 * "Average bet" of a group: where the members put each team, how far the
 * viewer strayed from the others, and the boldest pick that is right.
 * Pure; the caller only uses it once bets are revealed.
 */

export interface ConsensusMember {
  userId: string
  username: string
  predictions: string[]
}

export interface ConsensusTeam {
  /** Display name (the official one when the team is in the table). */
  team: string
  /** Average position the group gave it (unrounded). */
  average: number
  /** counts[i] = members who put the team at position i + 1. */
  counts: number[]
  /** The viewer's position for the team (null: not in the viewer's bet). */
  mine: number | null
  /** Position in the real table (null: no table, or not in it). */
  real: number | null
}

export interface ContrarianPick {
  team: string
  mine: number
  /** Average position the OTHER members gave the team. */
  othersAverage: number
  /** mine - othersAverage: negative = the viewer put the team higher. */
  diff: number
}

export interface BoldHit {
  userId: string
  username: string
  team: string
  position: number
  /** Average position the other members gave the team. */
  othersAverage: number
  /** |position - othersAverage|: how far from the group the pick was. */
  distance: number
  /** Other members who also put the team exactly there. */
  sameCount: number
}

export interface GroupConsensus {
  /** Members with a bet. */
  members: number
  /** Positions in the table (columns of the heat map). */
  size: number
  /** Ordered by average position: the group's "average table". */
  teams: ConsensusTeam[]
  /** The viewer's biggest disagreements with the rest of the group. */
  contrarian: ContrarianPick[]
  /** The right pick (exact position) furthest from the others' average. */
  boldestHit: BoldHit | null
}

interface Options {
  viewerId?: string | null
  /** Real table: enables `real` and `boldestHit`. */
  table?: TeamPositionAPIResponse[]
  contrarianCount?: number
  /** A disagreement smaller than this (in positions) is not "contrarian". */
  minContrarianGap?: number
}

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

export function buildGroupConsensus(
  entries: ConsensusMember[],
  {
    viewerId = null,
    table = [],
    contrarianCount = 3,
    minContrarianGap = 2,
  }: Options = {}
): GroupConsensus {
  const members = entries.filter((entry) => entry.predictions.length > 0)
  const size = Math.max(0, ...members.map((entry) => entry.predictions.length))

  const officialName = new Map(
    table.map((team) => [normalizeTeamName(team.name), team.name])
  )
  const realPosition = new Map(
    table.map((team) => [normalizeTeamName(team.name), team.position])
  )

  // team key -> userId -> position (1-based)
  const positions = new Map<string, Map<string, number>>()
  const displayName = new Map<string, string>()
  members.forEach((member) => {
    member.predictions.forEach((team, index) => {
      const key = normalizeTeamName(team)
      if (!displayName.has(key)) {
        displayName.set(key, officialName.get(key) ?? team)
      }
      const byUser = positions.get(key) ?? new Map<string, number>()
      // A bet lists each team once; keep the first if it ever repeats.
      if (!byUser.has(member.userId)) byUser.set(member.userId, index + 1)
      positions.set(key, byUser)
    })
  })

  const othersAverage = (key: string, userId: string) => {
    const others = Array.from(positions.get(key) ?? [])
      .filter(([id]) => id !== userId)
      .map(([, position]) => position)
    return others.length > 0 ? average(others) : null
  }

  const teams: ConsensusTeam[] = Array.from(positions, ([key, byUser]) => {
    const counts = Array.from({ length: size }, () => 0)
    byUser.forEach((position) => counts[position - 1]++)
    return {
      team: displayName.get(key) ?? key,
      average: average(Array.from(byUser.values())),
      counts,
      mine: (viewerId && byUser.get(viewerId)) || null,
      real: realPosition.get(key) ?? null,
    }
  }).sort((a, b) => a.average - b.average || a.team.localeCompare(b.team))

  const viewer = members.find((member) => member.userId === viewerId)
  const contrarian: ContrarianPick[] = viewer
    ? viewer.predictions
        .flatMap((team, index) => {
          const key = normalizeTeamName(team)
          const others = othersAverage(key, viewer.userId)
          if (others === null) return []
          const mine = index + 1
          return [
            {
              team: displayName.get(key) ?? team,
              mine,
              othersAverage: others,
              diff: mine - others,
            },
          ]
        })
        .filter((pick) => Math.abs(pick.diff) >= minContrarianGap)
        .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.mine - b.mine)
        .slice(0, contrarianCount)
    : []

  const realKeyAt = new Map(
    table.map((team) => [team.position, normalizeTeamName(team.name)])
  )
  let boldestHit: BoldHit | null = null
  members.forEach((member) => {
    member.predictions.forEach((team, index) => {
      const position = index + 1
      const key = normalizeTeamName(team)
      if (realKeyAt.get(position) !== key) return
      const others = othersAverage(key, member.userId)
      if (others === null) return

      const distance = Math.abs(position - others)
      if (distance < 1) return
      const sameCount = Array.from(positions.get(key) ?? []).filter(
        ([id, pos]) => id !== member.userId && pos === position
      ).length

      const candidate: BoldHit = {
        userId: member.userId,
        username: member.username,
        team: displayName.get(key) ?? team,
        position,
        othersAverage: others,
        distance,
        sameCount,
      }
      if (!boldestHit || isBolder(candidate, boldestHit)) boldestHit = candidate
    })
  })

  return {
    members: members.length,
    size,
    teams,
    contrarian,
    boldestHit,
  }
}

/** Further from the others first, then fewer who agreed, then higher up. */
const isBolder = (a: BoldHit, b: BoldHit) =>
  a.distance !== b.distance
    ? a.distance > b.distance
    : a.sameCount !== b.sameCount
      ? a.sameCount < b.sameCount
      : a.position !== b.position
        ? a.position < b.position
        : a.username.localeCompare(b.username) < 0
