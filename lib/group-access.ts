import { prisma } from '@/lib/prisma'

/**
 * A group's data (rankings, history) is visible to approved members, and to
 * anyone when the group is public with public viewing enabled.
 */
export async function canViewGroup(
  groupId: string,
  userId: string | null | undefined
): Promise<boolean> {
  const group = await prisma.betGroup.findUnique({
    where: { id: groupId },
    select: { isPrivate: true, allowPublicViewing: true },
  })
  if (!group) return false

  if (!group.isPrivate && group.allowPublicViewing) return true
  return isApprovedMember(groupId, userId)
}

/** Whether `userId` is an APPROVED member of the group. */
export async function isApprovedMember(
  groupId: string,
  userId: string | null | undefined
): Promise<boolean> {
  if (!userId) return false
  const membership = await prisma.userBetGroup.findFirst({
    where: { groupId, userId, requestStatus: { status: 'APPROVED' } },
    select: { userId: true },
  })
  return membership !== null
}
