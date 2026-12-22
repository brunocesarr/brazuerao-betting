import { RuleTypeEnum } from '@/constants/constants'
import { parseStoredTable } from '@/lib/final-standings'
import { prisma } from '@/lib/prisma'
import {
  buildGroupAchievements,
  type GroupAchievements,
  type SeasonResultRecord,
} from '@/utils/achievements.utils'

const asArray = <T>(value: unknown): T[] =>
  Array.isArray(value) ? (value as T[]) : []

/**
 * Medals and Hall of Fame of a group. Only closed seasons count: their
 * results are frozen and every bet is already public to the group.
 */
export async function getGroupAchievements(
  groupId: string
): Promise<GroupAchievements> {
  const groupSeasons = await prisma.groupSeason.findMany({
    where: { groupId, closedAt: { not: null } },
    orderBy: { year: 'desc' },
    select: {
      year: true,
      rulesSnapshot: true,
      finalStandings: true,
      season: { select: { finalStandings: true } },
      results: {
        orderBy: { sortOrder: 'asc' },
        select: {
          userId: true,
          username: true,
          position: true,
          totalScore: true,
          score: true,
          predictions: true,
        },
      },
    },
  })

  return buildGroupAchievements(
    groupSeasons.map((gs) => {
      // Same table the season was scored against (see final-standings).
      const own = parseStoredTable(gs.finalStandings)
      const table =
        own.length > 0 ? own : parseStoredTable(gs.season.finalStandings)

      return {
        year: gs.year,
        table,
        championRuleIds: asArray<{ id?: unknown; ruleType?: unknown }>(
          gs.rulesSnapshot
        )
          .filter((rule) => rule.ruleType === RuleTypeEnum.champion)
          .map((rule) => String(rule.id)),
        results: gs.results.map((result): SeasonResultRecord => ({
          userId: result.userId,
          username: result.username,
          position: result.position,
          totalScore: result.totalScore,
          score: asArray<SeasonResultRecord['score'][number]>(result.score),
          predictions: asArray<unknown>(result.predictions).filter(
            (team): team is string => typeof team === 'string'
          ),
        })),
      }
    })
  )
}
