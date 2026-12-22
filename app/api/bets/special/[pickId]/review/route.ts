import { recordAdminAction } from '@/lib/admin-audit'
import { authOptions } from '@/lib/auth'
import { specialPickErrorResponse } from '@/lib/special-pick-http'
import { reviewSpecialPick } from '@/repositories/special-pick.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const bodySchema = z.object({
  action: z.enum(['DENY', 'KEEP']),
  note: z.string().trim().max(300).optional(),
})

/** Group admin decision on a bonus pick: deny it (scores 0) or keep it. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ pickId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = bodySchema.safeParse(await request.json().catch(() => null))
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }

    const { pickId } = await params
    const pick = await reviewSpecialPick(
      session.user.id,
      pickId,
      body.data.action,
      body.data.note
    )
    await recordAdminAction({
      actorId: session.user.id,
      action:
        body.data.action === 'DENY'
          ? 'SPECIAL_PICK_DENIED'
          : 'SPECIAL_PICK_KEPT',
      groupId: pick.groupId,
      season: pick.season,
      targetUserId: pick.userId,
      details: {
        pickId,
        kind: pick.kind,
        team: pick.team,
        position: pick.position,
        note: body.data.note ?? null,
      },
    })
    return NextResponse.json({ pick })
  } catch (error) {
    console.error('Erro ao revisar aposta extra:', error)
    return (
      specialPickErrorResponse(error) ??
      NextResponse.json({ error: 'Falha ao revisar a aposta' }, { status: 500 })
    )
  }
}
