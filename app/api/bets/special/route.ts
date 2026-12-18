import { authOptions } from '@/lib/auth'
import { getWritableSeasonYear, resolveSeasonYear } from '@/lib/season'
import { openSeasonIfDue } from '@/lib/season-lifecycle'
import {
  findUnknownTeams,
  getSeasonTeams,
  isOfficialTeamList,
} from '@/lib/season-teams'
import { specialPickErrorResponse } from '@/lib/special-pick-http'
import {
  deleteSpecialPick,
  listGroupSpecialPicks,
  saveSpecialPick,
} from '@/repositories/special-pick.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const kindSchema = z.enum(['BONUS', 'KAMIKAZE'])

const putBodySchema = z.object({
  groupId: z.string().min(1),
  kind: kindSchema,
  team: z.string().trim().min(1).max(80),
  position: z.number().int().min(1).max(40),
})

const deleteBodySchema = z.object({
  groupId: z.string().min(1),
  kind: kindSchema,
})

const invalidBody = (error: z.ZodError) =>
  NextResponse.json(
    { error: 'Dados inválidos', details: error.issues },
    { status: 400 }
  )

/** Season that writes go to (opens the new season first if its year began). */
async function resolveWritableSeason(): Promise<number> {
  const now = new Date()
  await openSeasonIfDue(now)
  return getWritableSeasonYear(now)
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const groupId = searchParams.get('groupId')
    if (!groupId) {
      return NextResponse.json(
        { error: 'groupId é obrigatório' },
        { status: 400 }
      )
    }
    const season = await resolveSeasonYear(searchParams.get('season'))

    return NextResponse.json(
      await listGroupSpecialPicks(session.user.id, groupId, season)
    )
  } catch (error) {
    console.error('Erro ao buscar apostas extras:', error)
    return (
      specialPickErrorResponse(error) ??
      NextResponse.json(
        { error: 'Falha ao buscar apostas extras' },
        { status: 500 }
      )
    )
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = putBodySchema.safeParse(await request.json().catch(() => null))
    if (!body.success) return invalidBody(body.error)

    const season = await resolveWritableSeason()

    // Same team check as regular bets: only clubs of the season, and a
    // position inside its table.
    const seasonTeams = await getSeasonTeams(season).catch(() => null)
    if (seasonTeams && isOfficialTeamList(seasonTeams.source)) {
      const invalidTeams = findUnknownTeams([body.data.team], seasonTeams.teams)
      if (invalidTeams.length > 0) {
        return NextResponse.json(
          { error: 'Este time não disputa esta temporada', invalidTeams },
          { status: 400 }
        )
      }
      if (body.data.position > seasonTeams.teams.length) {
        return NextResponse.json(
          { error: 'Posição fora da tabela da temporada' },
          { status: 400 }
        )
      }
    }

    const pick = await saveSpecialPick(session.user.id, season, body.data)
    return NextResponse.json({ pick })
  } catch (error) {
    console.error('Erro ao salvar aposta extra:', error)
    return (
      specialPickErrorResponse(error) ??
      NextResponse.json(
        { error: 'Falha ao salvar aposta extra' },
        { status: 500 }
      )
    )
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = deleteBodySchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) return invalidBody(body.error)

    const season = await resolveWritableSeason()
    await deleteSpecialPick(
      session.user.id,
      season,
      body.data.groupId,
      body.data.kind
    )
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erro ao remover aposta extra:', error)
    return (
      specialPickErrorResponse(error) ??
      NextResponse.json(
        { error: 'Falha ao remover aposta extra' },
        { status: 500 }
      )
    )
  }
}
