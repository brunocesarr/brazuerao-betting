import { authOptions } from '@/lib/auth'
import {
  buildMergedLeaderboard,
  MergedLeaderboardError,
} from '@/lib/merged-leaderboard'
import { resolveSeasonYear } from '@/lib/season'
import {
  MAX_MERGED_GROUPS,
  MIN_MERGED_GROUPS,
  OWN_RULES,
  parseGroupIds,
} from '@/utils/merged-leaderboard.utils'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Temporary ranking joining several groups:
 * `?groups=a,b[,c…]&season=YYYY[&rules=own|<groupId>]`. Nothing is stored;
 * see lib/merged-leaderboard.ts for access, points and secrecy.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const groupIds = parseGroupIds(searchParams.get('groups'))

  if (groupIds.length < MIN_MERGED_GROUPS) {
    return NextResponse.json(
      { error: `Escolha pelo menos ${MIN_MERGED_GROUPS} grupos` },
      { status: 400 }
    )
  }
  if (groupIds.length > MAX_MERGED_GROUPS) {
    return NextResponse.json(
      { error: `Dá para juntar no máximo ${MAX_MERGED_GROUPS} grupos` },
      { status: 400 }
    )
  }

  const rulesParam = searchParams.get('rules')
  const rulesGroupId =
    rulesParam && rulesParam !== OWN_RULES ? rulesParam : null

  try {
    const [session, season] = await Promise.all([
      getServerSession(authOptions),
      resolveSeasonYear(searchParams.get('season')),
    ])

    const result = await buildMergedLeaderboard({
      groupIds,
      season,
      viewerId: session?.user?.id,
      rulesGroupId,
    })

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    if (error instanceof MergedLeaderboardError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      )
    }
    console.error('Erro ao juntar os rankings dos grupos:', error)
    return NextResponse.json(
      { error: 'Falha ao juntar os rankings dos grupos' },
      { status: 500 }
    )
  }
}
