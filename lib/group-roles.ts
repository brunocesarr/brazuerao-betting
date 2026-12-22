import { prisma } from '@/lib/prisma'
import { type Prisma, type UserBetGroup } from '@prisma/client'

type Tx = Prisma.TransactionClient | typeof prisma

/** Roles allowed to manage a group (edit, close bets, approve requests). */
export const GROUP_MANAGER_ROLES = ['ADMIN', 'ROOT'] as const

export class GroupForbiddenError extends Error {
  constructor(message = 'Insufficient role') {
    super(message)
    this.name = 'GroupForbiddenError'
  }
}

/** True for ADMIN/ROOT role names (case-insensitive). */
export const isManagerRole = (roleName?: string | null): boolean =>
  !!roleName &&
  (GROUP_MANAGER_ROLES as readonly string[]).includes(roleName.toUpperCase())

/**
 * Owner = whoever may promote/demote admins and delete the group:
 * - ROOT always;
 * - the creator (BetGroup.createdById);
 * - legacy groups with no known creator: any ADMIN (previous behavior).
 */
export const ownsGroup = (
  createdById: string | null,
  userId: string,
  roleName?: string | null
): boolean => {
  const role = roleName?.toUpperCase()
  if (role === 'ROOT') return true
  if (createdById) return createdById === userId
  return role === 'ADMIN'
}

/**
 * Throws GroupForbiddenError unless `userId` is an APPROVED ADMIN or ROOT of
 * the group. An admin put back to pending or rejected manages nothing.
 */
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
      requestStatus: { status: 'APPROVED' },
    },
  })
  if (!relation) throw new GroupForbiddenError()
  return relation
}

/**
 * Throws GroupForbiddenError unless `userId` belongs to the group: approved,
 * or pending (a pending member may bet while waiting; it only counts once
 * approved). Rejected people are not members.
 */
export async function assertGroupMember(
  userId: string,
  groupId: string,
  client: Tx = prisma
): Promise<UserBetGroup> {
  const relation = await client.userBetGroup.findFirst({
    where: {
      groupId,
      userId,
      requestStatus: { status: { not: 'REJECTED' } },
    },
  })
  if (!relation) throw new GroupForbiddenError('Not a member of this group')
  return relation
}

/** True when `userId` owns the group (see `ownsGroup`). */
export async function isGroupOwner(
  userId: string,
  groupId: string,
  client: Tx = prisma
): Promise<boolean> {
  const relation = await client.userBetGroup.findUnique({
    where: { groupId_userId: { groupId, userId } },
    select: {
      roleGroup: { select: { name: true } },
      group: { select: { createdById: true } },
    },
  })
  if (!relation) return false
  return ownsGroup(relation.group.createdById, userId, relation.roleGroup.name)
}

/** Throws GroupForbiddenError unless `userId` owns the group. */
export async function assertGroupOwner(
  userId: string,
  groupId: string,
  client: Tx = prisma
): Promise<void> {
  if (!(await isGroupOwner(userId, groupId, client))) {
    throw new GroupForbiddenError(
      'Apenas o criador do grupo pode realizar esta ação'
    )
  }
}
