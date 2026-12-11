import { predictionSchema, userBetPredictionsSchema } from '@/helpers/schemas'
import { prisma } from '@/lib/prisma'
import { getGroupDeadline } from '@/repositories/group-season.repository'
import { getUserGroups } from '@/repositories/user-bet-group.repository'
import { UserBetDBModel } from '@/types/entities'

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
    const existingBets = await fetchUserBets(userId, validatedData.season)

    const updatedBets = await handleBetCreationOrUpdate(
      userId,
      groupId,
      validatedData,
      existingBets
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
    const existingBets = await fetchUserBets(userId, season)
    const defaultUserBet = existingBets.find((bet) => !bet.groupId)
    if (!defaultUserBet) throw new Error('No default bet to assign.')

    // A bet in this group already exists: it wins and the default is dropped
    // (same rule as saving a group bet). Moving the default would duplicate
    // (userId, groupId, season), which the unique index rejects.
    const groupBet = existingBets.find((bet) => bet.groupId === groupId)
    if (groupBet) {
      await prisma.bet.delete({ where: { id: defaultUserBet.id } })
      return parseBetPredictions([groupBet])
    }

    const updatedBet = await prisma.bet.update({
      where: { id: defaultUserBet.id },
      data: { groupId },
    })

    return parseBetPredictions([updatedBet])
  } catch (error) {
    console.error('Update group id for user bet error:', error)
    throw error
  }
}

// Helper functions
const fetchUserBets = async (userId: string, season: number) => {
  return prisma.bet.findMany({
    where: { userId, season },
  })
}

const handleBetCreationOrUpdate = async (
  userId: string,
  groupId: string | null,
  validatedData: { predictions: string[]; season: number },
  existingBets: UserBetDBModel[]
): Promise<UserBetDBModel[]> => {
  if (groupId) {
    return [await handleGroupBet(userId, groupId, validatedData, existingBets)]
  }

  return updateAndCreateNonExpiredBets(
    userId,
    validatedData.season,
    existingBets,
    validatedData.predictions
  )
}

const createBet = async (
  userId: string,
  groupId: string | null,
  validatedData: { predictions: string[]; season: number }
) => {
  return prisma.bet.create({
    data: {
      userId,
      groupId,
      season: validatedData.season,
      predictions: validatedData.predictions,
    },
  })
}

const handleGroupBet = async (
  userId: string,
  groupId: string,
  validatedData: { predictions: string[]; season: number },
  existingBets: UserBetDBModel[]
): Promise<UserBetDBModel> => {
  await validateGroupDeadline(groupId, validatedData.season)

  const existingBet = existingBets.find((bet) => bet.groupId === groupId)

  const defaultBet = existingBets.find((bet) => !bet.groupId)
  if (defaultBet) {
    await prisma.bet.delete({ where: { id: defaultBet.id } })
  }

  if (existingBet) {
    return updateBet(existingBet.id, validatedData.predictions)
  }

  return createBet(userId, groupId, validatedData)
}

const validateGroupDeadline = async (groupId: string, season: number) => {
  const deadlineAt = await getGroupDeadline(groupId, season)

  if (deadlineAt.getTime() <= new Date().getTime()) {
    throw new Error('Deadline date expired.')
  }
}

const updateBet = async (betId: string, predictions: string[]) => {
  return prisma.bet.update({
    where: { id: betId },
    data: {
      predictions,
      updatedAt: new Date(),
    },
  })
}

const updateAndCreateNonExpiredBets = async (
  userId: string,
  season: number,
  existingBets: UserBetDBModel[],
  predictions: string[]
): Promise<UserBetDBModel[]> => {
  const groups = await getUserGroups(userId)

  const nonExpiredGroupIds = groups
    .filter((group) => group.deadlineAt.getTime() > new Date().getTime())
    .map((group) => group.groupId)

  if (nonExpiredGroupIds.length === 0) {
    throw new Error('Deadline date expired.')
  }

  const defaultBet = existingBets.find((bet) => !bet.groupId)

  const betsToUpdate = existingBets.filter(
    (bet) => bet.groupId && nonExpiredGroupIds.includes(bet.groupId)
  )
  const groupIdsWithBet = new Set(betsToUpdate.map((bet) => bet.groupId))
  const groupIdsWithoutBet = nonExpiredGroupIds.filter(
    (groupId) => !groupIdsWithBet.has(groupId)
  )

  // One transaction: if anything fails, the default bet is not lost.
  return prisma.$transaction(async (tx) => {
    if (defaultBet) {
      await tx.bet.delete({ where: { id: defaultBet.id } })
    }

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
