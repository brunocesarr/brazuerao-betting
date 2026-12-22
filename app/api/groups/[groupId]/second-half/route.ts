import { authOptions } from '@/lib/auth'
import { canViewGroup } from '@/lib/group-access'
import { GroupForbiddenError } from '@/lib/group-roles'
import { getActiveSeasonYear, resolveSeasonYear } from '@/lib/season'
import { getSeasonTeams, isOfficialTeamList } from '@/lib/season-teams'
import {
  getSecondHalfOverview,
  saveSecondHalfBet,
  SecondHalfClosedError,
} from '@/lib/second-half'
import { checkBetTeams, hasDuplicateTeams } from '@/utils/bet-validation.utils'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const MAX_TEAMS = 30

const putBodySchema = z.object({
  predictions: z
    .array(z.string().trim().min(1))
    .min(1)
    .max(MAX_TEAMS)
    .refine((teams) => !hasDuplicateTeams(teams), {
      message: 'Cada time só pode aparecer uma vez',
    }),
})

const notFound = () =>
  NextResponse.json({ error: 'Grupo não encontrado' }, { status: 404 })

/**
 * The group's second-half mini-bolão for a season: state, the viewer's bet
 * and the ranking (others' bets hidden until its deadline). Same access
 * rule as the group ranking.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const { groupId } = await params
    const session = await getServerSession(authOptions)
    const viewerId = session?.user?.id ?? null

    // Same 404 for "missing" and "not allowed", so group ids don't leak.
    if (!(await canViewGroup(groupId, viewerId))) return notFound()

    const { searchParams } = new URL(request.url)
    const season = await resolveSeasonYear(searchParams.get('season'))

    return NextResponse.json(
      await getSecondHalfOverview(groupId, season, viewerId),
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (error) {
    console.error('Erro ao buscar o mini-bolão do 2º turno:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar o mini-bolão do 2º turno' },
      { status: 500 }
    )
  }
}

/** Saves the viewer's second-half bet (active season, while it is open). */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const { groupId } = await params
    const body = putBodySchema.safeParse(await request.json().catch(() => null))
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }

    const season = await getActiveSeasonYear()
    const { predictions } = body.data

    // A full table, same rule as the main bet.
    const seasonTeams = await getSeasonTeams(season).catch(() => null)
    if (seasonTeams && seasonTeams.source !== 'none') {
      const issue = checkBetTeams(
        predictions,
        seasonTeams.teams.map((team) => team.name),
        isOfficialTeamList(seasonTeams.source)
      )
      if (issue) {
        return NextResponse.json(
          {
            error:
              issue.code === 'UNKNOWN_TEAMS'
                ? 'Seu palpite tem times que não disputam esta temporada'
                : `Seu palpite precisa ter todos os ${issue.expected} times da temporada`,
          },
          { status: 400 }
        )
      }
    }

    const saved = await saveSecondHalfBet(
      session.user.id,
      groupId,
      season,
      predictions
    )
    return NextResponse.json({ bet: saved })
  } catch (error) {
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Você não participa deste grupo' },
        { status: 403 }
      )
    }
    if (error instanceof SecondHalfClosedError) {
      return NextResponse.json(
        { error: 'O mini-bolão do 2º turno não está aberto para palpites' },
        { status: 409 }
      )
    }
    console.error('Erro ao salvar o palpite do 2º turno:', error)
    return NextResponse.json(
      { error: 'Falha ao salvar o palpite do 2º turno' },
      { status: 500 }
    )
  }
}
