import { predictionSchema, userBetPredictionsSchema } from '@/helpers/schemas'
import { assertGroupMember } from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import { getGroupDeadline } from '@/repositories/group-season.repository'
import { UserBetDBModel } from '@/types/entities'
import { Prisma } from '@prisma/client'

type Tx = Prisma.TransactionClient

export class BetDeadlineError extends Error {
  constructor(message = 'Deadline date expired.') {
    super(message)
    this.name = 'BetDeadlineError'
  }
}

export class DefaultBetNotFoundError extends Error {
  constructor(message = 'No default bet to assign.') {
    super(message)
    this.name = 'DefaultBetNotFoundError'
  }
}

// MARK: - Bets
export const getUserBets = async (
  userId: string,
  season: number = new Date().getFullYear()
): Promise<UserBetDBModel[]> => {
  try {
    const bets = await prisma.bet.findMany({
      where: {
        userId,
        season: season,
      },
    })

    if (!bets) {
      return []
    }

    return bets.map((bet) => {
      return {
        ...bet,
        predictions: predictionSchema.parse(bet.predictions),
      }
    })
  } catch (error) {
    console.error('Get user bets error:', error)
    throw error
  }
}

export const getUserBetsByGroupId = async (
  groupId: string,
  season: number = new Date().getFullYear()
): Promise<UserBetDBModel[]> => {
  try {
    const bets = await prisma.bet.findMany({
      where: {
        season: season,
        groupId,
      },
    })

    if (!bets) {
      return []
    }

    return bets.map((bet) => {
      return {
        ...bet,
        predictions: predictionSchema.parse(bet.predictions),
      }
    })
  } catch (error) {
    console.error('Get user bets by groupId error:', error)
    throw error
  }
}

/**
 * Saves a bet.
 * - With `groupId`: for that group only (the user must belong to it and its
 *   deadline must be open). The default bet (groupId null) is KEPT, so it
 *   can still be assigned to the user's other groups.
 * - Without it: for every approved group of the user whose deadline for
 *   `season` is still open. These predictions supersede the default bet,
 *   which is discarded.
 */
export const createUserBet = async (
  userId: string,
  predictions: string[],
  groupId: string | null,
  season: number = new Date().getFullYear()
): Promise<UserBetDBModel[]> => {
  try {
    const validatedData = userBetPredictionsSchema.parse({
      predictions,
      season,
    })

    const updatedBets = groupId
      ? [await handleGroupBet(userId, groupId, validatedData)]
      : await updateAndCreateNonExpiredBets(
          userId,
          validatedData.season,
          validatedData.predictions
        )

    return parseBetPredictions(updatedBets)
  } catch (error) {
    console.error('Create/update user bet error:', error)
    throw error
  }
}

export const updateGroupIdForDefaultUserBet = async (
  userId: string,
  groupId: string,
  season: number = new Date().getFullYear()
): Promise<UserBetDBModel[]> => {
  try {
    // Moving a bet into a group is placing a bet there: same checks.
    await assertGroupMember(userId, groupId)
    await validateGroupDeadline(groupId, season)

    return await prisma.$transaction(async (tx) => {
      const defaultBets = await tx.bet.findMany({
        where: { userId, season, groupId: null },
        orderBy: { updatedAt: 'desc' },
      })
      const [latest, ...stale] = defaultBets
      if (!latest) throw new DefaultBetNotFoundError()

      if (stale.length > 0) {
        await tx.bet.deleteMany({
          where: { id: { in: stale.map((bet) => bet.id) } },
        })
      }

      // A bet in this group already exists: it wins, and the default bet is
      // kept for the user's other groups (nothing is silently lost).
      const groupBet = await tx.bet.findFirst({
        where: { userId, season, groupId },
      })
      if (groupBet) return parseBetPredictions([groupBet])

      const updatedBet = await tx.bet.update({
        where: { id: latest.id },
        data: { groupId },
      })
      return parseBetPredictions([updatedBet])
    })
  } catch (error) {
    console.error('Update group id for user bet error:', error)
    throw error
  }
}

// Helper functions
const handleGroupBet = async (
  userId: string,
  groupId: string,
  validatedData: { predictions: string[]; season: number }
): Promise<UserBetDBModel> => {
  await assertGroupMember(userId, groupId)
  await validateGroupDeadline(groupId, validatedData.season)

  // Read and write together: no duplicate row. The default bet is not
  // touched here; it stays available for the user's other groups.
  return prisma.$transaction(async (tx) => {
    const existingBet = await tx.bet.findFirst({
      where: { userId, season: validatedData.season, groupId },
    })

    if (existingBet) {
      return tx.bet.update({
        where: { id: existingBet.id },
        data: {
          predictions: validatedData.predictions,
          updatedAt: new Date(),
        },
      })
    }

    return tx.bet.create({
      data: {
        userId,
        groupId,
        season: validatedData.season,
        predictions: validatedData.predictions,
      },
    })
  })
}

const validateGroupDeadline = async (groupId: string, season: number) => {
  const deadlineAt = await getGroupDeadline(groupId, season)

  if (deadlineAt.getTime() <= Date.now()) {
    throw new BetDeadlineError()
  }
}

/**
 * Groups where the user may still bet for `season`: APPROVED membership
 * only (pending requests are not members), deadline taken from that
 * season's GroupSeason (legacy BetGroup fallback, same rule as
 * getGroupDeadline), and never a group whose season was already finalized.
 */
const getOpenGroupIds = async (
  tx: Tx,
  userId: string,
  season: number
): Promise<string[]> => {
  const memberships = await tx.userBetGroup.findMany({
    where: { userId, requestStatus: { status: 'APPROVED' } },
    select: { groupId: true, group: { select: { deadlineAt: true } } },
  })
  if (memberships.length === 0) return []

  const groupSeasons = await tx.groupSeason.findMany({
    where: {
      year: season,
      groupId: { in: memberships.map((membership) => membership.groupId) },
    },
    select: { groupId: true, deadlineAt: true, closedAt: true },
  })
  const byGroup = new Map(groupSeasons.map((gs) => [gs.groupId, gs]))
  const now = Date.now()

  return memberships
    .filter(({ groupId, group }) => {
      const groupSeason = byGroup.get(groupId)
      if (groupSeason?.closedAt) return false
      const deadline = groupSeason?.deadlineAt ?? group.deadlineAt
      return deadline.getTime() > now
    })
    .map(({ groupId }) => groupId)
}

const updateAndCreateNonExpiredBets = async (
  userId: string,
  season: number,
  predictions: string[]
): Promise<UserBetDBModel[]> => {
  // One transaction: if anything fails, the default bet is not lost, and
  // the open groups are read on the same snapshot that is written.
  return prisma.$transaction(async (tx) => {
    const openGroupIds = await getOpenGroupIds(tx, userId, season)
    if (openGroupIds.length === 0) {
      throw new BetDeadlineError()
    }

    // These predictions now apply to every open group: they supersede the
    // default bet.
    await tx.bet.deleteMany({ where: { userId, season, groupId: null } })

    const betsToUpdate = await tx.bet.findMany({
      where: { userId, season, groupId: { in: openGroupIds } },
      select: { id: true, groupId: true },
    })
    const groupIdsWithBet = new Set(betsToUpdate.map((bet) => bet.groupId))
    const groupIdsWithoutBet = openGroupIds.filter(
      (groupId) => !groupIdsWithBet.has(groupId)
    )

    const updatedBets = await tx.bet.updateManyAndReturn({
      where: { id: { in: betsToUpdate.map((bet) => bet.id) } },
      data: {
        predictions,
        updatedAt: new Date(),
      },
    })
    const createdBets = await tx.bet.createManyAndReturn({
      data: groupIdsWithoutBet.map((groupId) => ({
        userId,
        groupId,
        season,
        predictions,
      })),
    })

    return [...updatedBets, ...createdBets]
  })
}

const parseBetPredictions = (bets: UserBetDBModel[]): UserBetDBModel[] => {
  return bets.map((bet) => ({
    ...bet,
    predictions: predictionSchema.parse(bet.predictions),
  }))
}
