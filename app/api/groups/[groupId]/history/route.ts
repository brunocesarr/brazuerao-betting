import { authOptions } from '@/lib/auth'
import { canViewGroup } from '@/lib/group-access'
import { prisma } from '@/lib/prisma'
import { getGroupHistory } from '@/repositories/group-season.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

/** Season-by-season record of a group: winners and the viewer's result. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const { groupId } = await params
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id ?? null

    if (!(await canViewGroup(groupId, userId))) {
      // Same answer for "missing" and "not allowed": don't reveal group ids.
      return NextResponse.json(
        { error: 'Grupo não encontrado' },
        { status: 404 }
      )
    }

    const [group, seasons] = await Promise.all([
      prisma.betGroup.findUniqueOrThrow({
        where: { id: groupId },
        select: { id: true, name: true },
      }),
      getGroupHistory(groupId, userId),
    ])

    return NextResponse.json({
      groupId: group.id,
      name: group.name,
      seasons,
    })
  } catch (error) {
    console.error('Erro ao buscar histórico do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar histórico do grupo' },
      { status: 500 }
    )
  }
}
