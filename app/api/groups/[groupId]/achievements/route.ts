import { authOptions } from '@/lib/auth'
import { canViewGroup } from '@/lib/group-access'
import { getGroupAchievements } from '@/lib/group-achievements'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Medals (Nostradamus, Kamikaze certeiro, Lanterna…) and the all-time Hall
 * of Fame of a group, from its closed seasons. Same access rule as the
 * group ranking.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const { groupId } = await params
    const session = await getServerSession(authOptions)

    // Same 404 for "missing" and "not allowed", so group ids don't leak.
    if (!(await canViewGroup(groupId, session?.user?.id))) {
      return NextResponse.json(
        { error: 'Grupo não encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json(
      { groupId, ...(await getGroupAchievements(groupId)) },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (error) {
    console.error('Erro ao buscar conquistas do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar as conquistas do grupo' },
      { status: 500 }
    )
  }
}
