import { adminActorOf, recordAdminAction } from '@/lib/admin-audit'
import { rejectUnlessAdmin } from '@/lib/admin-auth'
import { teamInputSchema } from '@/lib/team-schemas'
import {
  deleteTeam,
  saveTeam,
  TeamConflictError,
  TeamNotFoundError,
} from '@/lib/teams'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ teamId: string }> }

const notFound = () =>
  NextResponse.json({ error: 'Time não encontrado' }, { status: 404 })

/** Edits name, slug, SofaScore id or aliases. Takes effect without a deploy. */
export async function PATCH(request: NextRequest, { params }: Params) {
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
    const { teamId } = await params
    const team = await saveTeam(body.data, teamId)
    await recordAdminAction({
      actorId: await adminActorOf(),
      action: 'TEAM_SAVED',
      targetId: team.id,
      targetName: team.name,
      details: { aliases: team.aliases, slug: team.slug },
    })
    return NextResponse.json({ team })
  } catch (error) {
    if (error instanceof TeamNotFoundError) return notFound()
    if (error instanceof TeamConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 })
    }
    console.error('Erro ao editar time:', error)
    return NextResponse.json({ error: 'Falha ao editar time' }, { status: 500 })
  }
}

/** Bets keep the names they have: only the aliases stop applying. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const denied = await rejectUnlessAdmin(request)
  if (denied) return denied

  try {
    const { teamId } = await params
    const team = await deleteTeam(teamId)
    await recordAdminAction({
      actorId: await adminActorOf(),
      action: 'TEAM_DELETED',
      targetId: team.id,
      targetName: team.name,
      details: { aliases: team.aliases },
    })
    return NextResponse.json({ deleted: true })
  } catch (error) {
    if (error instanceof TeamNotFoundError) return notFound()
    console.error('Erro ao excluir time:', error)
    return NextResponse.json(
      { error: 'Falha ao excluir time' },
      { status: 500 }
    )
  }
}
