import { prisma } from '@/lib/prisma'
import { type TeamPositionAPIResponse } from '@/types/api'
import { type LeaderboardEntry } from '@/types/domain'
import { type Prisma } from '@prisma/client'
import { createHash } from 'crypto'

/**
 * Cheap fingerprint of the data a group's live ranking is computed from,
 * besides the league table: bets, members, extra picks and their contests,
 * the season entry (extra rules, rules snapshot), the linked rules and the
 * names of who bet. A handful of aggregates instead of loading every bet.
 */
export async function leaderboardDataFingerprint(
  groupId: string,
  season: number
): Promise<string> {
  const [bets, memberships, picks, contests, groupSeason, ruleLinks, users] =
    await Promise.all([
      prisma.bet.aggregate({
        where: { groupId, season },
        _count: { _all: true },
        _max: { updatedAt: true },
      }),
      prisma.userBetGroup.aggregate({
        where: { groupId },
        _count: { _all: true },
        _max: { updatedAt: true },
      }),
      prisma.betSpecialPick.aggregate({
        where: { groupId, season },
        _count: { _all: true },
        _max: { updatedAt: true },
      }),
      prisma.betSpecialPickContest.aggregate({
        where: { pick: { groupId, season } },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      prisma.groupSeason.findUnique({
        where: { groupId_year: { groupId, year: season } },
        select: { updatedAt: true },
      }),
      prisma.scoringRuleBetGroup.findMany({
        where: { groupId },
        select: { ruleId: true },
        orderBy: { ruleId: 'asc' },
      }),
      // Renames show up in the ranking.
      prisma.user.aggregate({
        where: { bets: { some: { groupId, season } } },
        _max: { updatedAt: true },
      }),
    ])

  return JSON.stringify([
    bets._count._all,
    bets._max.updatedAt?.toISOString() ?? null,
    memberships._count._all,
    memberships._max.updatedAt?.toISOString() ?? null,
    picks._count._all,
    picks._max.updatedAt?.toISOString() ?? null,
    contests._count._all,
    contests._max.createdAt?.toISOString() ?? null,
    groupSeason?.updatedAt.toISOString() ?? null,
    ruleLinks.map((link) => link.ruleId),
    users._max.updatedAt?.toISOString() ?? null,
  ])
}

/**
 * Hash of the table plus the data fingerprint. The deploy id is part of it,
 * so a release that changes the scoring never serves an old ranking.
 */
export function leaderboardCacheKey(
  table: TeamPositionAPIResponse[],
  dataFingerprint: string
): string {
  const tableShape = table.map((team) => [
    team.position,
    team.name,
    team.played,
  ])
  return createHash('sha256')
    .update(
      JSON.stringify([
        process.env.VERCEL_GIT_COMMIT_SHA ?? 'local',
        tableShape,
        dataFingerprint,
      ])
    )
    .digest('hex')
}

/**
 * Returns the cached live ranking when nothing it depends on changed;
 * otherwise runs `compute` (with the same table) and stores the result.
 * The cache is an optimization only: if reading or writing it fails, the
 * ranking is computed as usual.
 */
export async function withLeaderboardCache(
  groupId: string,
  season: number,
  table: TeamPositionAPIResponse[],
  compute: () => Promise<LeaderboardEntry[]>
): Promise<LeaderboardEntry[]> {
  let key: string | null = null
  try {
    key = leaderboardCacheKey(
      table,
      await leaderboardDataFingerprint(groupId, season)
    )
    const cached = await prisma.leaderboardCache.findUnique({
      where: { groupId_season: { groupId, season } },
    })
    if (cached?.key === key && Array.isArray(cached.entries)) {
      return cached.entries as unknown as LeaderboardEntry[]
    }
  } catch (error) {
    console.error('[leaderboard-cache] read failed:', error)
  }

  const entries = await compute()

  if (key) {
    try {
      const data = {
        key,
        entries: entries as unknown as Prisma.InputJsonValue,
        computedAt: new Date(),
      }
      await prisma.leaderboardCache.upsert({
        where: { groupId_season: { groupId, season } },
        create: { groupId, season, ...data },
        update: data,
      })
    } catch (error) {
      console.error('[leaderboard-cache] write failed:', error)
    }
  }
  return entries
}
