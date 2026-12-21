import { authOptions } from '@/lib/auth'
import { GroupForbiddenError } from '@/lib/group-roles'
import {
  getWritableSeasonYear,
  resolveSeasonYear,
  SeasonClosedError,
} from '@/lib/season'
import { openSeasonIfDue } from '@/lib/season-lifecycle'
import { getSeasonTeams, isOfficialTeamList } from '@/lib/season-teams'
import {
  createUserBet,
  existsUser,
  getUserBets,
} from '@/repositories/brazuerao.repository'
import {
  BetConflictError,
  BetDeadlineError,
  DefaultBetNotFoundError,
  updateGroupIdForDefaultUserBet,
} from '@/repositories/user-bet.repository'
import { type UserBetAPIResponse } from '@/types/api'
import {
  type BetTeamsIssue,
  checkBetTeams,
  hasDuplicateTeams,
} from '@/utils/bet-validation.utils'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const MAX_TEAMS = 30

const postBodySchema = z.object({
  predictions: z
    .array(z.string().trim().min(1))
    .min(1)
    .max(MAX_TEAMS)
    // Normalized comparison: "Flamengo" and "flamengo" are the same team.
    .refine((teams) => !hasDuplicateTeams(teams), {
      message: 'Cada time só pode aparecer uma vez',
    }),
  groupId: z.string().min(1).nullable().optional(),
})

const patchBodySchema = z.object({
  groupId: z.string().min(1),
})

const invalidBody = (error: z.ZodError) =>
  NextResponse.json(
    { error: 'Dados inválidos', details: error.issues },
    { status: 400 }
  )

const betTeamsErrorResponse = (issue: BetTeamsIssue) => {
  if (issue.code === 'UNKNOWN_TEAMS') {
    return NextResponse.json(
      {
        error: 'Sua aposta tem times que não disputam esta temporada',
        invalidTeams: issue.teams,
      },
      { status: 400 }
    )
  }
  return NextResponse.json(
    {
      error: `Sua aposta precisa ter todos os ${issue.expected} times da temporada (recebidos: ${issue.received})`,
      missingTeams: issue.missing,
    },
    { status: 400 }
  )
}

/** Maps domain errors to HTTP responses; null means "unexpected". */
const knownErrorResponse = (error: unknown) => {
  if (error instanceof SeasonClosedError) {
    return NextResponse.json(
      { error: 'A temporada está encerrada para apostas' },
      { status: 409 }
    )
  }
  if (error instanceof BetDeadlineError) {
    return NextResponse.json(
      { error: 'O prazo de apostas deste grupo foi encerrado' },
      { status: 409 }
    )
  }
  if (error instanceof BetConflictError) {
    return NextResponse.json(
      {
        error:
          'Sua aposta foi alterada ao mesmo tempo em outra aba. Recarregue a página e tente novamente.',
      },
      { status: 409 }
    )
  }
  if (error instanceof GroupForbiddenError) {
    return NextResponse.json(
      { error: 'Você não participa deste grupo' },
      { status: 403 }
    )
  }
  if (error instanceof DefaultBetNotFoundError) {
    return NextResponse.json(
      { error: 'Nenhuma aposta padrão encontrada' },
      { status: 404 }
    )
  }
  return null
}

/**
 * Season that writes go to. Opens the new season first if its calendar year
 * just started (bets open on Jan 1, not when the previous one was closed).
 */
async function resolveWritableSeason(): Promise<number> {
  const now = new Date()
  await openSeasonIfDue(now)
  return getWritableSeasonYear(now)
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const season = await resolveSeasonYear(searchParams.get('season'))

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const bets = await getUserBets(session.user.id, season)
    return NextResponse.json({ bets: bets as UserBetAPIResponse[] })
  } catch (error) {
    console.error('Erro ao obter aposta:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar aposta' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = postBodySchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) return invalidBody(body.error)

    const { predictions, groupId } = body.data
    // Writes always target the active season; the client does not choose it.
    // A season whose year has not started yet is rejected (409).
    const season = await resolveWritableSeason()

    // A bet is always a full table. With an official list (live table or
    // admin-published) it must be exactly those teams; with a provisional
    // list only its size is enforced, since teams may still change.
    const seasonTeams = await getSeasonTeams(season).catch(() => null)
    if (seasonTeams && seasonTeams.source !== 'none') {
      const issue = checkBetTeams(
        predictions,
        seasonTeams.teams.map((team) => team.name),
        isOfficialTeamList(seasonTeams.source)
      )
      if (issue) return betTeamsErrorResponse(issue)
    }

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const bet = await createUserBet(
      session.user.id,
      predictions,
      groupId ?? null,
      season
    )
    return NextResponse.json({ bet })
  } catch (error) {
    console.error('Erro ao salvar aposta:', error)
    return (
      knownErrorResponse(error) ??
      NextResponse.json({ error: 'Falha ao salvar aposta' }, { status: 500 })
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = patchBodySchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) return invalidBody(body.error)

    const season = await resolveWritableSeason()

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const bet = await updateGroupIdForDefaultUserBet(
      session.user.id,
      body.data.groupId,
      season
    )
    return NextResponse.json({ bet })
  } catch (error) {
    console.error('Erro ao atualizar a aposta:', error)
    return (
      knownErrorResponse(error) ??
      NextResponse.json(
        { error: 'Falha ao atualizar a aposta' },
        { status: 500 }
      )
    )
  }
}
