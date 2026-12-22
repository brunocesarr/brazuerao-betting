import { areBetsRevealed, redactEntries } from '@/lib/bet-visibility'
import { getScoringTableForGroup } from '@/lib/final-standings'
import { canViewGroup, isApprovedMember } from '@/lib/group-access'
import { prisma } from '@/lib/prisma'
import { getLeaderboard } from '@/repositories/brazuerao.repository'
import {
  getGroupSeason,
  getGroupSeasonRules,
  getSpecialRuleSettings,
} from '@/repositories/group-season.repository'
import { calculateScore } from '@/services/scoring.service'
import type {
  MergedLeaderboardAPIResponse,
  MergedLeaderboardEntry,
} from '@/types/api'
import {
  rankMergedEntries,
  scoringFingerprint,
} from '@/utils/merged-leaderboard.utils'

/** A refused merge, with the HTTP status the route answers. */
export class MergedLeaderboardError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
    this.name = 'MergedLeaderboardError'
  }
}

export const MERGE_NOT_FOUND = 'Grupo não encontrado'
export const MERGE_RULES_NOT_SELECTED =
  'As regras escolhidas precisam ser de um dos grupos juntados'
export const MERGE_BETS_SECRET =
  'Só dá para usar as regras de um grupo para todos depois do prazo de apostas de todos os grupos escolhidos'

interface BuildMergedLeaderboardInput {
  groupIds: string[]
  season: number
  viewerId: string | null | undefined
  /** Re-score every bet with this group's rules; null keeps each group's points. */
  rulesGroupId: string | null
}

/**
 * One ranking with every member of the chosen groups. Each bet is its own
 * row, tagged with its group. Nothing is stored.
 *
 * - Access: the viewer must be able to open every group's ranking (same
 *   rule as the group page); otherwise the same 404 as a missing group.
 * - Points: by default each row keeps its group's points (live or frozen,
 *   exactly what the group shows). With `rulesGroupId`, every bet is scored
 *   again with that group's standard rules against its table (bonus and
 *   kamikaze left out, as in the simulator).
 * - Secrecy: each group's rows are hidden as on its own page. Re-scoring
 *   needs everyone's bets, so it is only allowed once every group's bets
 *   are revealed: new totals under other rules would hint at secret bets.
 */
export async function buildMergedLeaderboard({
  groupIds,
  season,
  viewerId,
  rulesGroupId,
}: BuildMergedLeaderboardInput): Promise<MergedLeaderboardAPIResponse> {
  const access = await Promise.all(
    groupIds.map((groupId) => canViewGroup(groupId, viewerId))
  )
  if (access.some((allowed) => !allowed)) {
    throw new MergedLeaderboardError(MERGE_NOT_FOUND, 404)
  }
  if (rulesGroupId && !groupIds.includes(rulesGroupId)) {
    throw new MergedLeaderboardError(MERGE_RULES_NOT_SELECTED, 400)
  }

  const [names, perGroup] = await Promise.all([
    prisma.betGroup.findMany({
      where: { id: { in: groupIds } },
      select: { id: true, name: true },
    }),
    Promise.all(
      groupIds.map(async (groupId) => {
        const [entries, revealed, viewerIsMember, rules, special, groupSeason] =
          await Promise.all([
            getLeaderboard(groupId, season),
            areBetsRevealed(groupId, season),
            isApprovedMember(groupId, viewerId),
            getGroupSeasonRules(groupId, season),
            getSpecialRuleSettings(groupId, season),
            getGroupSeason(groupId, season),
          ])
        const closed = Boolean(groupSeason?.closedAt)
        return {
          groupId,
          entries,
          revealed,
          viewerIsMember,
          rules,
          closed,
          fingerprint: scoringFingerprint(rules, special, closed),
        }
      })
    ),
  ])

  const nameOf = new Map(names.map((group) => [group.id, group.name]))
  const canRescore = perGroup.every((group) => group.revealed)
  const sameScoring = perGroup.every(
    (group) => group.fingerprint === perGroup[0].fingerprint
  )

  let rescore:
    ((predictions: string[]) => MergedLeaderboardEntry['score']) | null = null
  if (rulesGroupId) {
    if (!canRescore) throw new MergedLeaderboardError(MERGE_BETS_SECRET, 409)
    const rules = perGroup.find(
      (group) => group.groupId === rulesGroupId
    )!.rules
    const { table } = await getScoringTableForGroup(rulesGroupId, season)
    rescore = (predictions) => calculateScore(predictions, rules, table)
  }

  const rows: Omit<MergedLeaderboardEntry, 'position'>[] = perGroup.flatMap(
    (group) => {
      const groupName = nameOf.get(group.groupId) ?? ''
      const scored = group.entries.map((entry) => {
        if (!rescore) return entry
        const score = rescore(entry.predictions)
        return {
          ...entry,
          score,
          totalScore: score.reduce((total, item) => total + item.score, 0),
          special: undefined,
        }
      })
      return redactEntries(scored, viewerId, group.revealed, {
        viewerIsMember: group.viewerIsMember,
      }).map(({ position: _position, ...entry }) => ({ ...entry, groupName }))
    }
  )

  const comparable = rescore !== null || sameScoring

  return {
    season,
    rulesGroupId,
    comparable,
    sameScoring,
    canRescore,
    groups: perGroup.map((group) => ({
      groupId: group.groupId,
      name: nameOf.get(group.groupId) ?? '',
      participants: group.entries.length,
      revealed: group.revealed,
      closed: group.closed,
    })),
    entries: rankMergedEntries(rows, comparable),
  }
}
