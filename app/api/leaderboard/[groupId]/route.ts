import { authOptions } from '@/lib/auth'
import { areBetsRevealed, redactEntries } from '@/lib/bet-visibility'
import { canViewGroup, isApprovedMember } from '@/lib/group-access'
import { resolveSeasonYear } from '@/lib/season'
import { getLeaderboard } from '@/repositories/brazuerao.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const { groupId } = await params
    const session = await getServerSession(authOptions)

    // Approved members, or anyone when the group is public with viewing on.
    // Same 404 for "missing" and "not allowed", so group ids don't leak.
    if (!(await canViewGroup(groupId, session?.user?.id))) {
      return NextResponse.json(
        { error: 'Grupo não encontrado' },
        { status: 404 }
      )
    }

    const { searchParams } = new URL(request.url)
    const season = await resolveSeasonYear(searchParams.get('season'))

    const [scores, revealed, viewerIsMember] = await Promise.all([
      getLeaderboard(groupId, season),
      areBetsRevealed(groupId, season),
      isApprovedMember(groupId, session?.user?.id),
    ])

    // Bets stay secret until the lock: hiding them in the UI is not enough,
    // the API response itself must not carry other members' picks.
    return NextResponse.json(
      redactEntries(scores, session?.user?.id, revealed, { viewerIsMember }),
      {
        headers: { 'Cache-Control': 'private, no-store' },
      }
    )
  } catch (error) {
    console.error('Erro ao buscar classificacão do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar classificacão do grupo' },
      { status: 500 }
    )
  }
}
