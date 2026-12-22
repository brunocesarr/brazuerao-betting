import { adminActorOf, recordAdminAction } from '@/lib/admin-audit'
import { rejectUnlessAdmin } from '@/lib/admin-auth'
import { teamInputSchema } from '@/lib/team-schemas'
import { listTeams, saveTeam, TeamConflictError } from '@/lib/teams'
import { RAW_TEAM_ALIASES } from '@/utils/team-name.utils'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/** Teams with their aliases, plus the built-in list (site admins). */
export async function GET(request: NextRequest) {
  const denied = await rejectUnlessAdmin(request)
  if (denied) return denied

  try {
    return NextResponse.json(
      { teams: await listTeams(), builtIn: RAW_TEAM_ALIASES },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (error) {
    console.error('Erro ao listar times:', error)
    return NextResponse.json(
      { error: 'Falha ao listar times' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const denied = await rejectUnlessAdmin(request)
  if (denied) return denied

  const body = teamInputSchema.safeParse(await request.json().catch(() => null))
  if (!body.success) {
    return NextResponse.json(
      {
        error: body.error.issues[0]?.message ?? 'Dados inválidos',
        details: body.error.issues,
      },
      { status: 400 }
    )
  }

  try {
    const team = await saveTeam(body.data)
    await recordAdminAction({
      actorId: await adminActorOf(),
      action: 'TEAM_SAVED',
      targetId: team.id,
      targetName: team.name,
      details: { created: true, aliases: team.aliases, slug: team.slug },
    })
    return NextResponse.json({ team }, { status: 201 })
  } catch (error) {
    if (error instanceof TeamConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 })
    }
    console.error('Erro ao criar time:', error)
    return NextResponse.json({ error: 'Falha ao criar time' }, { status: 500 })
  }
}
