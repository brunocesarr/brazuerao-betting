import { authOptions } from '@/lib/auth'
import { canViewGroup } from '@/lib/group-access'
import { resolveSeasonYear } from '@/lib/season'
import { getGroupSeasonRules } from '@/repositories/group-season.repository'
import {
  type GroupSeasonRulesAPIResponse,
  type SeasonRuleAPIResponse,
} from '@/types/api'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Rules a group was scored with in a season: the frozen snapshot of that
 * year (e.g. champion = 5 in 2023-2025), or the group's current rules for
 * groups without one. Same access rule as the group ranking.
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

    const rules: SeasonRuleAPIResponse[] = (
      await getGroupSeasonRules(groupId, season)
    )
      .map(
        ({
          id,
          ruleType,
          description,
          points,
          priority,
          ranges,
          cumulative,
        }) => ({
          id,
          ruleType: ruleType as SeasonRuleAPIResponse['ruleType'],
          description,
          points,
          priority,
          ...(ranges ? { ranges } : {}),
          ...(cumulative ? { cumulative: true } : {}),
        })
      )
      .sort((a, b) => a.priority - b.priority)

    const body: GroupSeasonRulesAPIResponse = { year: season, rules }
    return NextResponse.json(body, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    console.error('Erro ao buscar regras do grupo na temporada:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar as regras do grupo' },
      { status: 500 }
    )
  }
}
