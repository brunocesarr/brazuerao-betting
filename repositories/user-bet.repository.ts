import { predictionSchema, userBetPredictionsSchema } from '@/helpers/schemas'
import { assertGroupMember } from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import { getGroupDeadline } from '@/repositories/group-season.repository'
import { getUserGroups } from '@/repositories/user-bet-group.repository'
import { UserBetDBModel } from '@/types/entities'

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
 * Saves a bet. With `groupId`, for that group only (the user must belong to
 * it and its deadline must be open). Without it, for every group of the user
 * whose deadline is still open. Default bets are always discarded.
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

      // A bet in this group already exists: it wins and the default is
      // dropped (same rule as saving a group bet).
      const groupBet = await tx.bet.findFirst({
        where: { userId, season, groupId },
      })
      if (groupBet) {
        await tx.bet.delete({ where: { id: latest.id } })
        return parseBetPredictions([groupBet])
      }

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

  // Reads and writes together: no lost default bet, no duplicate row.
  return prisma.$transaction(async (tx) => {
    await tx.bet.deleteMany({
      where: { userId, season: validatedData.season, groupId: null },
    })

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

const updateAndCreateNonExpiredBets = async (
  userId: string,
  season: number,
  predictions: string[]
): Promise<UserBetDBModel[]> => {
  const groups = await getUserGroups(userId)

  const nonExpiredGroupIds = groups
    .filter((group) => group.deadlineAt.getTime() > Date.now())
    .map((group) => group.groupId)

  if (nonExpiredGroupIds.length === 0) {
    throw new BetDeadlineError()
  }

  // One transaction: if anything fails, the default bet is not lost.
  return prisma.$transaction(async (tx) => {
    await tx.bet.deleteMany({ where: { userId, season, groupId: null } })

    const betsToUpdate = await tx.bet.findMany({
      where: { userId, season, groupId: { in: nonExpiredGroupIds } },
      select: { id: true, groupId: true },
    })
    const groupIdsWithBet = new Set(betsToUpdate.map((bet) => bet.groupId))
    const groupIdsWithoutBet = nonExpiredGroupIds.filter(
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
