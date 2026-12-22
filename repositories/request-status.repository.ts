import { DefaultValues, RequestStatusEnum } from '@/constants/constants'
import {
  assertGroupManager,
  GroupForbiddenError,
  isGroupOwner,
  isManagerRole,
} from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import { getWritableSeasonYear, SeasonClosedError } from '@/lib/season'
import { unfollowBetGroup } from '@/repositories/user-bet-group.repository'
import {
  BetDeadlineError,
  DefaultBetNotFoundError,
  updateGroupIdForDefaultUserBet,
} from '@/repositories/user-bet.repository'
import { getUserById } from '@/repositories/user.repository'
import { type CurrentRequestBetGroup, type RequestStatus } from '@/types/domain'

export class InvalidRequestStatusError extends Error {
  constructor(message = 'Invalid request status') {
    super(message)
    this.name = 'InvalidRequestStatusError'
  }
}

// MARK: - Request Status
export const getAllRequestStatus = async () => {
  try {
    if (DefaultValues.requestStatus.length > 0) {
      DefaultValues.pendingRequestStatus = DefaultValues.requestStatus.find(
        (status) => status.status === RequestStatusEnum.pending
      )
      DefaultValues.approvedRequestStatus = DefaultValues.requestStatus.find(
        (status) => status.status === RequestStatusEnum.approved
      )
      return DefaultValues.requestStatus
    }
    const requestStatus = await prisma.requestStatus.findMany()
    const formattedValues = requestStatus.map((item) => {
      let status: RequestStatusEnum = RequestStatusEnum.rejected
      if (
        Object.values(RequestStatusEnum).includes(
          item.status as RequestStatusEnum
        )
      ) {
        status = item.status as RequestStatusEnum
      }
      return {
        ...item,
        status,
      }
    })
    DefaultValues.requestStatus = formattedValues
    DefaultValues.pendingRequestStatus = formattedValues.find(
      (status) => status.status === RequestStatusEnum.pending
    )
    DefaultValues.approvedRequestStatus = formattedValues.find(
      (status) => status.status === RequestStatusEnum.approved
    )
    return formattedValues
  } catch (error) {
    console.error('Get request status error:', error)
    return []
  }
}

export const getCurrentRequestsByGroupId = async (
  userId: string,
  groupId: string
) => {
  try {
    await assertGroupManager(userId, groupId)

    const [userGroupRelations, group] = await Promise.all([
      prisma.userBetGroup.findMany({
        where: {
          groupId,
        },
        orderBy: {
          updatedAt: 'desc',
        },
        include: {
          roleGroup: { select: { name: true } },
        },
      }),
      prisma.betGroup.findUnique({
        where: { id: groupId },
        select: { createdById: true },
      }),
    ])

    const [requestStatus, userInfos] = await Promise.all([
      getAllRequestStatus(),
      prisma.user.findMany({
        where: {
          id: {
            in: userGroupRelations.map((relation) => relation.userId),
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
        },
        orderBy: {
          name: 'asc',
        },
      }),
    ])

    return userGroupRelations.map((relation) => {
      const userInfo = userInfos.find((user) => user.id === relation.userId)
      const status = requestStatus.find(
        (option) => option.id === relation.requestStatusId
      )?.status
      return {
        groupId: relation.groupId,
        userId: relation.userId,
        username: userInfo?.name,
        email: userInfo?.email,
        requestStatusId: relation.requestStatusId,
        requestStatusDescription: status,
        createdAt: relation.createdAt,
        role: relation.roleGroup.name.toUpperCase(),
        isCreator:
          group?.createdById != null && group.createdById === relation.userId,
      } as CurrentRequestBetGroup
    })
  } catch (error) {
    console.error('Get current requests error:', error)
    throw error
  }
}

/**
 * Once approved, the member's default bet (made before joining any group)
 * starts counting in this group. Done here, for the APPROVED member: the
 * client used to call PATCH /api/bets after approving, which moved the
 * ADMIN's own default bet instead. Best effort: no default bet, or a group
 * whose deadline already passed, simply leaves things as they are.
 */
const assignDefaultBetOnApproval = async (userId: string, groupId: string) => {
  try {
    const season = await getWritableSeasonYear()
    await updateGroupIdForDefaultUserBet(userId, groupId, season)
  } catch (error) {
    if (
      error instanceof DefaultBetNotFoundError ||
      error instanceof BetDeadlineError ||
      error instanceof SeasonClosedError
    ) {
      return
    }
    console.error('Assign default bet on approval error:', error)
  }
}

export const updateRequestStatus = async (
  adminUserId: string,
  userId: string,
  groupId: string,
  statusId: string
) => {
  try {
    await assertGroupManager(adminUserId, groupId)

    if (adminUserId === userId) {
      throw new GroupForbiddenError('Managers cannot change their own request')
    }

    const [target, group, actorIsOwner] = await Promise.all([
      prisma.userBetGroup.findUnique({
        where: { groupId_userId: { groupId, userId } },
        include: { roleGroup: { select: { name: true } } },
      }),
      prisma.betGroup.findUnique({
        where: { id: groupId },
        select: { createdById: true },
      }),
      isGroupOwner(adminUserId, groupId),
    ])

    if (!target) {
      throw new GroupForbiddenError('Usuário não participa deste grupo')
    }
    if (group?.createdById != null && group.createdById === userId) {
      throw new GroupForbiddenError('O criador do grupo não pode ser removido')
    }
    // Admins manage regular members; only the owner manages other admins.
    if (isManagerRole(target.roleGroup.name) && !actorIsOwner) {
      throw new GroupForbiddenError(
        'Apenas o criador do grupo pode gerenciar outros administradores'
      )
    }

    const [userInfo, requestStatus] = await Promise.all([
      getUserById(userId),
      getAllRequestStatus(),
    ])

    const targetStatus = requestStatus.find(
      (status: RequestStatus) => status.id === statusId
    )
    if (!targetStatus) throw new InvalidRequestStatusError()

    if (targetStatus.status === RequestStatusEnum.rejected) {
      return unfollowBetGroup(userId, groupId)
    }

    const updatedUserBetGroup = await prisma.userBetGroup.update({
      where: {
        groupId_userId: {
          userId,
          groupId,
        },
      },
      data: {
        requestStatusId: statusId,
      },
    })

    if (targetStatus.status === RequestStatusEnum.approved) {
      await assignDefaultBetOnApproval(userId, groupId)
    }

    return {
      groupId: updatedUserBetGroup.groupId,
      userId: updatedUserBetGroup.userId,
      username: userInfo?.name,
      email: userInfo?.email,
      requestStatusId: updatedUserBetGroup.requestStatusId,
      requestStatusDescription: targetStatus.status,
      createdAt: updatedUserBetGroup.createdAt,
      role: target.roleGroup.name.toUpperCase(),
      isCreator: false,
    } as CurrentRequestBetGroup
  } catch (error) {
    console.error('Update request status error:', error)
    throw error
  }
}
