import { adminActorOf, recordAdminAction } from '@/lib/admin-audit'
import { rejectUnlessAdmin } from '@/lib/admin-auth'
import { prisma } from '@/lib/prisma'
import { getSeasonTeams, parseSeasonTeams } from '@/lib/season-teams'
import { type TeamPositionAPIResponse } from '@/types/api'
import { normalizeTeamName } from '@/utils/team-name.utils'
import { Prisma } from '@prisma/client'
import { NextResponse } from 'next/server'
import { z } from 'zod'

const MAX_TEAMS = 30

const bodySchema = z
  .object({
    teams: z
      .array(
        z
          .object({
            // Use the Globo Esporte spelling: scoring compares bet names with
            // the live table names.
            name: z.string().trim().min(1).max(60),
            shield: z.string().url().optional(),
          })
          .strict()
      )
      .min(2)
      .max(MAX_TEAMS)
      .refine(
        (teams) =>
          new Set(teams.map((team) => normalizeTeamName(team.name))).size ===
          teams.length,
        { message: 'Cada time só pode aparecer uma vez' }
      )
      .refine((teams) => teams.length % 2 === 0, {
        message: 'O número de times deve ser par (turno e returno)',
      }),
  })
  .strict()

type RouteContext = { params: Promise<{ year: string }> }

const parseYear = async ({ params }: RouteContext) => {
  const year = parseInt((await params).year)
  return Number.isInteger(year) ? year : null
}

/** Current list for the season: what is stored and what bettors see. */
export async function GET(request: Request, context: RouteContext) {
  const rejected = await rejectUnlessAdmin(request)
  if (rejected) return rejected

  const year = await parseYear(context)
  if (year === null) {
    return NextResponse.json({ error: 'Invalid year' }, { status: 400 })
  }

  const season = await prisma.season.findUnique({ where: { year } })
  if (!season) {
    return NextResponse.json({ error: 'Season not found' }, { status: 404 })
  }

  return NextResponse.json({
    year,
    stored: parseSeasonTeams(season.teams),
    resolved: await getSeasonTeams(year),
  })
}

/**
 * Publishes the teams of a season (before its league starts). Replaces any
 * previous list. ADMIN_SECRET or ROOT session.
 */
export async function PUT(request: Request, context: RouteContext) {
  const rejected = await rejectUnlessAdmin(request)
  if (rejected) return rejected

  const year = await parseYear(context)
  if (year === null) {
    return NextResponse.json({ error: 'Invalid year' }, { status: 400 })
  }

  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success) {
    return NextResponse.json(
      { error: 'Invalid body', details: body.error.issues },
      { status: 400 }
    )
  }

  const [season, previous] = await Promise.all([
    prisma.season.findUnique({ where: { year } }),
    prisma.season.findUnique({
      where: { year: year - 1 },
      select: { finalStandings: true },
    }),
  ])
  if (!season) {
    return NextResponse.json({ error: 'Season not found' }, { status: 404 })
  }
  if (season.status === 'FINISHED') {
    return NextResponse.json(
      { error: `Season ${year} is FINISHED; its teams can no longer change` },
      { status: 409 }
    )
  }

  const teams = body.data.teams
  await prisma.season.update({
    where: { year },
    data: { teams: teams as unknown as Prisma.InputJsonValue },
  })
  await recordAdminAction({
    actorId: await adminActorOf(),
    action: 'SEASON_TEAMS_SET',
    season: year,
    details: { teams: teams.map((team) => team.name) },
  })

  // Names that were not in last season: should be only the promoted teams.
  // Anything else is most likely a spelling mismatch with the Globo table.
  const previousTable = Array.isArray(previous?.finalStandings)
    ? (previous.finalStandings as unknown as TeamPositionAPIResponse[])
    : []
  const known = new Set(
    previousTable.map((team) => normalizeTeamName(team.name))
  )
  const notInPreviousSeason = teams
    .filter((team) => !known.has(normalizeTeamName(team.name)))
    .map((team) => team.name)

  return NextResponse.json({
    year,
    teams,
    notInPreviousSeason,
    warning:
      'Confira a grafia: os nomes precisam ser iguais aos da tabela do Globo Esporte.',
  })
}

/** Removes the published list (bettors fall back to the provisional one). */
export async function DELETE(request: Request, context: RouteContext) {
  const rejected = await rejectUnlessAdmin(request)
  if (rejected) return rejected

  const year = await parseYear(context)
  if (year === null) {
    return NextResponse.json({ error: 'Invalid year' }, { status: 400 })
  }

  const season = await prisma.season.findUnique({ where: { year } })
  if (!season) {
    return NextResponse.json({ error: 'Season not found' }, { status: 404 })
  }

  await prisma.season.update({
    where: { year },
    data: { teams: Prisma.DbNull },
  })
  await recordAdminAction({
    actorId: await adminActorOf(),
    action: 'SEASON_TEAMS_CLEARED',
    season: year,
  })

  return NextResponse.json({ year, teams: [] })
}
