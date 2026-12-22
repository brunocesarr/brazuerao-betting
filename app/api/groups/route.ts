import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getAllGroups } from '@/repositories/brazuerao.repository'
import { type UserBetGroup } from '@/types/domain'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'

/**
 * Private groups stay discoverable by name so people can ask to join, but
 * their details are only shown to members. Set to false to hide private
 * groups from non-members entirely (invite-only).
 */
const LIST_PRIVATE_GROUPS_TO_NON_MEMBERS = true

const redactPrivateGroup = (group: UserBetGroup): UserBetGroup => ({
  ...group,
  challenge: null,
})

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id
    const allGroups = await getAllGroups()

    if (!userId) {
      return NextResponse.json({
        groups: allGroups.filter(
          (group) => !group.isPrivate && group.allowPublicViewing
        ),
      })
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      // Rejected people are not members: private details stay hidden.
      select: {
        userBetGroups: {
          where: { requestStatus: { status: { not: 'REJECTED' } } },
          select: { groupId: true },
        },
      },
    })
    if (!user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const memberOf = new Set(user.userBetGroups.map((m) => m.groupId))
    const groups = allGroups.flatMap((group) => {
      if (!group.isPrivate || memberOf.has(group.groupId)) return [group]
      return LIST_PRIVATE_GROUPS_TO_NON_MEMBERS
        ? [redactPrivateGroup(group)]
        : []
    })

    return NextResponse.json({ groups })
  } catch (error) {
    console.error('Erro ao buscar grupos do usuário:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar grupos do usuário' },
      { status: 500 }
    )
  }
}
