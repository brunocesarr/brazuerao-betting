import { recordAdminAction } from '@/lib/admin-audit'
import { authOptions } from '@/lib/auth'
import { GroupForbiddenError } from '@/lib/group-roles'
import {
  finalizeGroupSeason,
  GroupSeasonFinalizeError,
} from '@/lib/group-season-finalize'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const bodySchema = z.object({
  /** Finalize even if the league table is not complete yet. */
  force: z.boolean().optional(),
})

/**
 * Finalizes the group's active season now: freezes its ranking as the
 * final ranking of the year (group ADMIN/ROOT only).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = bodySchema.safeParse(
      (await request.json().catch(() => null)) ?? {}
    )
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }

    const { groupId } = await params
    const result = await finalizeGroupSeason(session.user.id, groupId, {
      force: body.data.force ?? false,
    })
    await recordAdminAction({
      actorId: session.user.id,
      action: 'GROUP_SEASON_FINALIZED',
      groupId,
      details: { force: body.data.force ?? false, ...result },
    })

    return NextResponse.json({ finalized: true, ...result })
  } catch (error) {
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Apenas administradores do grupo podem finalizar o bolão' },
        { status: 403 }
      )
    }
    if (error instanceof GroupSeasonFinalizeError) {
      return NextResponse.json(
        { error: error.message, code: error.code, ...error.details },
        { status: error.code === 'OWNER_ONLY' ? 403 : 409 }
      )
    }
    console.error('Erro ao finalizar o bolão do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao finalizar o bolão do grupo' },
      { status: 500 }
    )
  }
}
