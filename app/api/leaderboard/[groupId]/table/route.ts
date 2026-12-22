import { authOptions } from '@/lib/auth'
import { getScoringTableForGroup } from '@/lib/final-standings'
import { canViewGroup } from '@/lib/group-access'
import { resolveSeasonYear } from '@/lib/season'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * League table the group's ranking is scored against (final once the
 * group-season is closed, live while open). Feeds the "what if" simulator
 * and the group's average bet. Same access rule as the group ranking.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  const { groupId } = await params
  const session = await getServerSession(authOptions)

  // Same 404 for "missing" and "not allowed", so group ids don't leak.
  if (!(await canViewGroup(groupId, session?.user?.id))) {
    return NextResponse.json({ error: 'Grupo não encontrado' }, { status: 404 })
  }

  const { searchParams } = new URL(request.url)
  const season = await resolveSeasonYear(searchParams.get('season'))

  try {
    return NextResponse.json(await getScoringTableForGroup(groupId, season), {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    console.error('Erro ao buscar a tabela do grupo:', error)
    return NextResponse.json(
      { error: 'Tabela do campeonato indisponível no momento' },
      { status: 503 }
    )
  }
}
