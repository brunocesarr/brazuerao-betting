import { RequestStatusEnum } from '@/constants/constants'
import {
  assertGroupManager,
  assertGroupOwner,
  GroupForbiddenError,
  isGroupOwner,
  ownsGroup,
} from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import {
  getActiveSeason,
  getActiveSeasonYear,
  SeasonClosedError,
} from '@/lib/season'
import { ensureGroupSeason } from '@/repositories/group-season.repository'
import { CurrentRequestBetGroup, UserBetGroup } from '@/types/domain'

/** Thrown when a group's bets for the active season are already closed. */
export class GroupBetsClosedError extends Error {
  constructor(message = 'Group bets are already closed') {
    super(message)
    this.name = 'GroupBetsClosedError'
  }
}

// MARK: - Groups
/**
 * Replaces each group's deadline with the one set for the active season
 * (GroupSeason) and exposes when the group's season was finalized. Groups
 * without an entry keep the legacy BetGroup deadline.
 */
const withSeasonDeadlines = async <
  T extends { groupId: string; deadlineAt: Date },
>(
  groups: T[]
): Promise<(T & { seasonClosedAt: Date | null })[]> => {
  if (groups.length === 0) return []

  const year = await getActiveSeasonYear()
  const rows = await prisma.groupSeason.findMany({
    where: { year, groupId: { in: groups.map((g) => g.groupId) } },
    select: { groupId: true, deadlineAt: true, closedAt: true },
  })
  const byGroup = new Map(rows.map((row) => [row.groupId, row]))

  return groups.map((g) => {
    const groupSeason = byGroup.get(g.groupId)
    return {
      ...g,
      deadlineAt: groupSeason?.deadlineAt ?? g.deadlineAt,
      seasonClosedAt: groupSeason?.closedAt ?? null,
    }
  })
}

export const getAllGroups = async (): Promise<UserBetGroup[]> => {
  try {
    const groups = await prisma.betGroup.findMany()

    return withSeasonDeadlines(
      groups.map((group) => {
        return {
          groupId: group.id,
          name: group.name,
          challenge: group.challenge,
          isPrivate: group.isPrivate,
          deadlineAt: group.deadlineAt,
          allowPublicViewing: group.allowPublicViewing,
        }
      })
    )
  } catch (error) {
    console.error('Get public groups error:', error)
    throw error
  }
}

export const getUserGroups = async (
  userId: string
): Promise<UserBetGroup[]> => {
  try {
    const userGroupRelations = await prisma.userBetGroup.findMany({
      where: {
        userId: userId,
      },
      orderBy: {
        updatedAt: 'desc',
      },
      include: {
        roleGroup: { select: { name: true } },
      },
    })
    const groups = await prisma.betGroup.findMany({
      where: {
        id: {
          in: userGroupRelations.map((relation) => relation.groupId),
        },
      },
    })

    const result = userGroupRelations
      .map((relation) => {
        const group = groups.find((group) => group.id === relation.groupId)
        if (!group) return null
        return {
          groupId: relation.groupId,
          name: group.name,
          challenge: group.challenge,
          isPrivate: group.isPrivate,
          deadlineAt: group.deadlineAt,
          allowPublicViewing: group.allowPublicViewing,
          userId: relation.userId,
          roleGroupId: relation.roleGroupId,
          requestStatusId: relation.requestStatusId,
          isOwner: ownsGroup(
            group.createdById,
            relation.userId,
            relation.roleGroup.name
          ),
        }
      })
      .filter((userGroup) => userGroup != null)

    return withSeasonDeadlines(result)
  } catch (error) {
    console.error('Get user groups error:', error)
    throw error
  }
}

export const getAllPublicUserGroups = async (): Promise<UserBetGroup[]> => {
  try {
    const groups = await prisma.betGroup.findMany({
      where: {
        isPrivate: false,
        allowPublicViewing: true,
      },
    })

    return withSeasonDeadlines(
      groups.map((group) => {
        return {
          groupId: group.id,
          name: group.name,
          challenge: group.challenge,
          isPrivate: group.isPrivate,
          deadlineAt: group.deadlineAt,
          allowPublicViewing: group.allowPublicViewing,
          userId: '',
          roleGroupId: '',
          requestStatusId: '',
        }
      })
    )
  } catch (error) {
    console.error('Get all public user groups error:', error)
    throw error
  }
}

export const updateBetGroup = async (
  userId: string,
  groupId: string,
  name: string,
  challenge: string | undefined,
  isPrivate: boolean,
  deadlineAt: Date,
  allowPublicViewing: boolean
) => {
  try {
    // ADMIN or ROOT of this group; throws GroupForbiddenError otherwise.
    const userGroupRelation = await assertGroupManager(userId, groupId)

    const year = await getActiveSeasonYear()

    // Dual-write: the legacy BetGroup.deadlineAt stays in sync until the
    // column is retired; GroupSeason is the source of truth.
    const [updatedBetGroup, effectiveDeadline, seasonClosedAt] =
      await prisma.$transaction(async (tx) => {
        const groupId = userGroupRelation.groupId
        const current = await ensureGroupSeason(groupId, year, deadlineAt, tx)
        // A closed season's results are frozen, so its deadline is history:
        // the other fields still save, the deadline is left as it was.
        const deadlineOpen = current.closedAt === null

        const group = await tx.betGroup.update({
          where: { id: groupId },
          data: {
            name,
            challenge,
            ...(deadlineOpen ? { deadlineAt } : {}),
            isPrivate,
            allowPublicViewing,
            updatedAt: new Date(),
          },
        })

        if (!deadlineOpen) {
          return [group, current.deadlineAt, current.closedAt] as const
        }

        const groupSeason = await tx.groupSeason.update({
          where: { groupId_year: { groupId, year } },
          data: { deadlineAt },
        })
        return [group, groupSeason.deadlineAt, groupSeason.closedAt] as const
      })

    return {
      groupId: updatedBetGroup.id,
      name: updatedBetGroup.name,
      challenge: updatedBetGroup.challenge,
      isPrivate: updatedBetGroup.isPrivate,
      deadlineAt: effectiveDeadline,
      allowPublicViewing: updatedBetGroup.allowPublicViewing,
      userId: userGroupRelation.userId,
      roleGroupId: userGroupRelation.roleGroupId,
      requestStatusId: userGroupRelation.requestStatusId,
      isOwner: await isGroupOwner(userId, groupId),
      seasonClosedAt,
    }
  } catch (error) {
    console.error('Update group error:', error)
    throw error
  }
}

/**
 * Closes the group's bets for the active season right now: its deadline
 * becomes `now`, which every bet write already checks. Reopening is done by
 * editing the group's deadline. Any ADMIN/ROOT of the group may do it.
 */
export const closeGroupBets = async (
  userId: string,
  groupId: string
): Promise<UserBetGroup> => {
  try {
    const relation = await assertGroupManager(userId, groupId)

    const season = await getActiveSeason()
    if (
      !season ||
      season.status === 'FINISHED' ||
      season.status === 'UPCOMING'
    ) {
      throw new SeasonClosedError(
        season?.year ?? new Date().getFullYear(),
        season?.status ?? 'NOT_CONFIGURED'
      )
    }

    const year = season.year
    const now = new Date()

    const group = await prisma.$transaction(async (tx) => {
      const [existing, legacy] = await Promise.all([
        tx.groupSeason.findUnique({
          where: { groupId_year: { groupId, year } },
        }),
        tx.betGroup.findUniqueOrThrow({
          where: { id: groupId },
          select: { deadlineAt: true },
        }),
      ])

      // Groups without a season entry yet still use the legacy deadline.
      const currentDeadline = existing?.deadlineAt ?? legacy.deadlineAt
      if (
        existing?.closedAt != null ||
        currentDeadline.getTime() <= now.getTime()
      ) {
        throw new GroupBetsClosedError()
      }

      if (existing) {
        await tx.groupSeason.update({
          where: { groupId_year: { groupId, year } },
          data: { deadlineAt: now },
        })
      } else {
        await ensureGroupSeason(groupId, year, now, tx)
      }

      // Legacy column kept in sync until it is retired.
      return tx.betGroup.update({
        where: { id: groupId },
        data: { deadlineAt: now, updatedAt: now },
      })
    })

    return {
      groupId: group.id,
      name: group.name,
      challenge: group.challenge,
      isPrivate: group.isPrivate,
      deadlineAt: now,
      allowPublicViewing: group.allowPublicViewing,
      userId: relation.userId,
      roleGroupId: relation.roleGroupId,
      requestStatusId: relation.requestStatusId,
      isOwner: await isGroupOwner(userId, groupId),
    }
  } catch (error) {
    console.error('Close group bets error:', error)
    throw error
  }
}

/**
 * Promotes an approved member to ADMIN or demotes an admin back to USER.
 * Only the group owner may do it; the creator and ROOT memberships are
 * never changed here, and nobody changes their own role.
 */
export const setGroupAdmin = async (
  ownerId: string,
  targetUserId: string,
  groupId: string,
  isAdmin: boolean
): Promise<CurrentRequestBetGroup> => {
  try {
    await assertGroupOwner(ownerId, groupId)

    if (ownerId === targetUserId) {
      throw new GroupForbiddenError('Você não pode alterar o seu próprio papel')
    }

    const [group, target, role] = await Promise.all([
      prisma.betGroup.findUniqueOrThrow({
        where: { id: groupId },
        select: { createdById: true },
      }),
      prisma.userBetGroup.findUnique({
        where: { groupId_userId: { groupId, userId: targetUserId } },
        include: { roleGroup: true, requestStatus: true },
      }),
      prisma.roleGroup.findFirstOrThrow({
        where: { name: isAdmin ? 'ADMIN' : 'USER' },
      }),
    ])

    if (!target) {
      throw new GroupForbiddenError('Usuário não participa deste grupo')
    }
    if (group.createdById === targetUserId) {
      throw new GroupForbiddenError('O criador do grupo é sempre administrador')
    }
    if (target.roleGroup.name.toUpperCase() === 'ROOT') {
      throw new GroupForbiddenError('O papel ROOT não pode ser alterado aqui')
    }
    if (target.requestStatus.status !== RequestStatusEnum.approved) {
      throw new GroupForbiddenError(
        'Apenas participantes aprovados podem ser administradores'
      )
    }

    const updated = await prisma.userBetGroup.update({
      where: { groupId_userId: { groupId, userId: targetUserId } },
      data: { roleGroupId: role.id },
      include: { user: { select: { name: true, email: true } } },
    })

    return {
      groupId: updated.groupId,
      userId: updated.userId,
      username: updated.user.name,
      email: updated.user.email,
      requestStatusId: updated.requestStatusId,
      requestStatusDescription: target.requestStatus
        .status as RequestStatusEnum,
      createdAt: updated.createdAt,
      role: role.name.toUpperCase(),
      isCreator: false,
    }
  } catch (error) {
    console.error('Set group admin error:', error)
    throw error
  }
}

export const createNewBetGroup = async (
  userId: string,
  name: string,
  challenge: string | undefined,
  isPrivate: boolean,
  deadlineAt: Date,
  allowPublicViewing: boolean,
  rules: string[]
) => {
  try {
    // Lookups first, outside the transaction (read-only, no lock needed).
    const [adminRole, approvedRequestStatus, year] = await Promise.all([
      prisma.roleGroup.findFirstOrThrow({ where: { name: 'ADMIN' } }),
      prisma.requestStatus.findFirstOrThrow({ where: { status: 'APPROVED' } }),
      getActiveSeasonYear(),
    ])
    const ruleIds = Array.from(new Set(rules))

    // All or nothing: a failure never leaves a group without its owner,
    // its rules or its season entry.
    const { newGroup, userBetGroup } = await prisma.$transaction(async (tx) => {
      const newGroup = await tx.betGroup.create({
        data: {
          name,
          challenge,
          isPrivate,
          deadlineAt,
          allowPublicViewing,
          createdById: userId,
        },
      })

      if (ruleIds.length > 0) {
        await tx.scoringRuleBetGroup.createMany({
          data: ruleIds.map((ruleId) => ({ ruleId, groupId: newGroup.id })),
        })
      }

      // Rules are linked first so the snapshot captures them.
      await ensureGroupSeason(newGroup.id, year, deadlineAt, tx)

      const userBetGroup = await tx.userBetGroup.create({
        data: {
          groupId: newGroup.id,
          userId,
          requestStatusId: approvedRequestStatus.id,
          roleGroupId: adminRole.id,
        },
      })

      return { newGroup, userBetGroup }
    })

    return {
      groupId: newGroup.id,
      name: newGroup.name,
      challenge: newGroup.challenge,
      isPrivate: newGroup.isPrivate,
      deadlineAt: newGroup.deadlineAt,
      allowPublicViewing: newGroup.allowPublicViewing,
      userId: userBetGroup.userId,
      roleGroupId: userBetGroup.roleGroupId,
      requestStatusId: userBetGroup.requestStatusId,
      isOwner: true,
    }
  } catch (error) {
    console.error('Create group error:', error)
    throw error
  }
}

export const deleteBetGroup = async (userId: string, groupId: string) => {
  try {
    // Only the group's owner may delete it (cascades bets and history);
    // other admins can only leave.
    await assertGroupOwner(userId, groupId)

    await prisma.betGroup.delete({
      where: {
        id: groupId,
      },
    })
  } catch (error) {
    console.error('Delete group error:', error)
    throw error
  }
}

export const joinBetGroup = async (userId: string, groupId: string) => {
  try {
    const [group, userRole, pendingRequestStatus] = await Promise.all([
      prisma.betGroup.findFirstOrThrow({
        where: {
          id: groupId,
        },
      }),
      prisma.roleGroup.findFirstOrThrow({
        where: { name: 'USER' },
      }),
      prisma.requestStatus.findFirstOrThrow({
        where: { status: 'PENDING' },
      }),
    ])

    const userBetGroup = await prisma.userBetGroup.create({
      data: {
        groupId: group.id,
        userId: userId,
        requestStatusId: pendingRequestStatus.id,
        roleGroupId: userRole.id,
      },
    })

    return {
      groupId: group.id,
      name: group.name,
      challenge: group.challenge,
      isPrivate: group.isPrivate,
      allowPublicViewing: group.allowPublicViewing,
      userId: userBetGroup.userId,
      roleGroupId: userBetGroup.roleGroupId,
      requestStatusId: userBetGroup.requestStatusId,
      isOwner: false,
    }
  } catch (error) {
    console.error('Joining group error:', error)
    throw error
  }
}

export const unfollowBetGroup = async (userId: string, groupId: string) => {
  try {
    await prisma.userBetGroup.delete({
      where: {
        groupId_userId: {
          userId: userId,
          groupId: groupId,
        },
      },
    })
  } catch (error) {
    console.error('Unfollowing group error:', error)
    throw error
  }
}
