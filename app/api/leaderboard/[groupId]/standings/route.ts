import { authOptions } from '@/lib/auth'
import { getFinalStandingsForGroup } from '@/lib/final-standings'
import { canViewGroup } from '@/lib/group-access'
import { resolveSeasonYear } from '@/lib/season'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Final league table a group's season was scored against (closed seasons
 * only). Same access rule as the group ranking.
 */
export async function GET(
  request: NextRequest,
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

    const { searchParams } = new URL(request.url)
    const season = await resolveSeasonYear(searchParams.get('season'))

    return NextResponse.json(await getFinalStandingsForGroup(groupId, season), {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    console.error('Erro ao buscar classificação final do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar a classificação final' },
      { status: 500 }
    )
  }
}
