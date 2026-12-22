import { redactEntries } from '@/lib/bet-visibility'
import { getScoringTableForGroup } from '@/lib/final-standings'
import { assertGroupMember } from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import { getGroupSeasonRules } from '@/repositories/group-season.repository'
import { calculateScore } from '@/services/scoring.service'
import { type SecondHalfOverviewAPIResponse } from '@/types/api'
import { rankLeaderboard } from '@/utils/ranking.utils'
import {
  isSecondHalfRevealed,
  secondHalfStatus,
} from '@/utils/second-half.utils'

/** Thrown when a second-half bet arrives outside its window. */
export class SecondHalfClosedError extends Error {
  constructor(message = 'The second-half mini-bolão is not accepting bets') {
    super(message)
    this.name = 'SecondHalfClosedError'
  }
}

const asTeams = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((team): team is string => typeof team === 'string')
    : []

/**
 * A group's second-half mini-bolão in one season: its state, the viewer's
 * bet and the ranking. The ranking is scored like the main bet (season
 * rules, standard only) against the group's table: live while the season
 * runs, final once it is frozen. Others' bets stay hidden until the
 * mini-bolão deadline; only approved members are ranked while the season
 * is open, and every bet once it is frozen (history survives leaving).
 */
export async function getSecondHalfOverview(
  groupId: string,
  season: number,
  viewerId: string | null,
  now: Date = new Date()
): Promise<SecondHalfOverviewAPIResponse> {
  const [group, groupSeason] = await Promise.all([
    prisma.betGroup.findUniqueOrThrow({
      where: { id: groupId },
      select: { name: true },
    }),
    prisma.groupSeason.findUnique({
      where: { groupId_year: { groupId, year: season } },
      select: {
        deadlineAt: true,
        closedAt: true,
        secondHalfEnabled: true,
        secondHalfDeadlineAt: true,
      },
    }),
  ])

  const status = groupSeason
    ? secondHalfStatus(
        {
          enabled: groupSeason.secondHalfEnabled,
          deadlineAt: groupSeason.secondHalfDeadlineAt,
          mainDeadlineAt: groupSeason.deadlineAt,
          closedAt: groupSeason.closedAt,
        },
        now
      )
    : 'disabled'

  const base: SecondHalfOverviewAPIResponse = {
    groupId,
    groupName: group.name,
    season,
    status,
    deadlineAt: groupSeason?.secondHalfDeadlineAt?.toISOString() ?? null,
    mainDeadlineAt: groupSeason?.deadlineAt.toISOString() ?? null,
    revealed: isSecondHalfRevealed(status),
    viewer: { isMember: false, canBet: false, bet: null },
    ranking: [],
    tableAvailable: true,
  }
  // Off: nothing to show (bets made before it was turned off stay stored).
  if (status === 'disabled') return base

  const [membership, bets, approved] = await Promise.all([
    viewerId
      ? prisma.userBetGroup.findFirst({
          where: { groupId, userId: viewerId },
          select: { requestStatus: { select: { status: true } } },
        })
      : null,
    prisma.secondHalfBet.findMany({
      where: { groupId, season },
      select: {
        userId: true,
        predictions: true,
        user: { select: { name: true } },
      },
    }),
    prisma.userBetGroup.findMany({
      where: { groupId, requestStatus: { status: 'APPROVED' } },
      select: { userId: true },
    }),
  ])

  const memberStatus = membership?.requestStatus?.status
  const isApproved = memberStatus === 'APPROVED'
  // Like the main bet: a pending member may bet; it counts once approved.
  const isMember = !!memberStatus && memberStatus !== 'REJECTED'
  const mine = bets.find((bet) => bet.userId === viewerId)

  const approvedIds = new Set(approved.map((member) => member.userId))
  const ranked =
    status === 'closed'
      ? bets
      : bets.filter((bet) => approvedIds.has(bet.userId))

  const overview: SecondHalfOverviewAPIResponse = {
    ...base,
    viewer: {
      isMember,
      canBet: isMember && status === 'open',
      bet: mine ? asTeams(mine.predictions) : null,
    },
  }
  if (ranked.length === 0) return overview

  let table
  try {
    table = (await getScoringTableForGroup(groupId, season)).table
  } catch (error) {
    console.error('[second-half] table unavailable:', error)
    return { ...overview, tableAvailable: false }
  }
  const rules = await getGroupSeasonRules(groupId, season)

  const entries = rankLeaderboard(
    ranked.map((bet) => {
      const predictions = asTeams(bet.predictions)
      const score = calculateScore(predictions, rules, table)
      return {
        userId: bet.userId,
        username: bet.user.name,
        predictions,
        score,
        totalScore: score.reduce((sum, item) => sum + item.score, 0),
      }
    })
  )

  return {
    ...overview,
    ranking: redactEntries(entries, viewerId, overview.revealed, {
      viewerIsMember: isApproved,
    }),
  }
}

/**
 * Saves (creates or replaces) a member's second-half bet for the active
 * season. The window is checked inside the transaction, with the group's
 * season row locked, so a bet never lands after the deadline or after the
 * mini-bolão was turned off.
 */
export async function saveSecondHalfBet(
  userId: string,
  groupId: string,
  season: number,
  predictions: string[]
) {
  return prisma.$transaction(async (tx) => {
    await assertGroupMember(userId, groupId, tx)

    const [row] = await tx.$queryRaw<
      {
        deadlineAt: Date
        closedAt: Date | null
        secondHalfEnabled: boolean
        secondHalfDeadlineAt: Date | null
      }[]
    >`SELECT "deadlineAt", "closedAt", "secondHalfEnabled", "secondHalfDeadlineAt" FROM "GroupSeason" WHERE "groupId" = ${groupId} AND "year" = ${season} FOR SHARE`

    const status = row
      ? secondHalfStatus({
          enabled: row.secondHalfEnabled,
          deadlineAt: row.secondHalfDeadlineAt,
          mainDeadlineAt: row.deadlineAt,
          closedAt: row.closedAt,
        })
      : 'disabled'
    if (status !== 'open') throw new SecondHalfClosedError()

    return tx.secondHalfBet.upsert({
      where: { userId_groupId_season: { userId, groupId, season } },
      create: { userId, groupId, season, predictions },
      update: { predictions },
      select: { predictions: true, updatedAt: true },
    })
  })
}
