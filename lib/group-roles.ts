import { prisma } from '@/lib/prisma'
import { Prisma, UserBetGroup } from '@prisma/client'

type Tx = Prisma.TransactionClient | typeof prisma

/** Roles allowed to manage a group (edit, delete, approve requests). */
export const GROUP_MANAGER_ROLES = ['ADMIN', 'ROOT'] as const

export class GroupForbiddenError extends Error {
  constructor(message = 'Insufficient role') {
    super(message)
    this.name = 'GroupForbiddenError'
  }
}

/** Throws GroupForbiddenError unless `userId` is ADMIN or ROOT of the group. */
export async function assertGroupManager(
  userId: string,
  groupId: string,
  client: Tx = prisma
): Promise<UserBetGroup> {
  const relation = await client.userBetGroup.findFirst({
    where: {
      userId,
      groupId,
      roleGroup: { name: { in: [...GROUP_MANAGER_ROLES] } },
    },
  })
  if (!relation) throw new GroupForbiddenError()
  return relation
}

/** Throws GroupForbiddenError unless `userId` belongs to the group. */
export async function assertGroupMember(
  userId: string,
  groupId: string,
  client: Tx = prisma
): Promise<UserBetGroup> {
  const relation = await client.userBetGroup.findUnique({
    where: { groupId_userId: { groupId, userId } },
  })
  if (!relation) throw new GroupForbiddenError('Not a member of this group')
  return relation
}
