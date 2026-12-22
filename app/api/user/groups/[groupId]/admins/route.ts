import { recordAdminAction } from '@/lib/admin-audit'
import { authOptions } from '@/lib/auth'
import { GroupForbiddenError } from '@/lib/group-roles'
import { setGroupAdmin } from '@/repositories/user-bet-group.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const patchBodySchema = z.object({
  userId: z.string().min(1),
  isAdmin: z.boolean(),
})

/** Promotes a member to admin or demotes an admin (group owner only). */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = patchBodySchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }

    const { groupId } = await params
    const member = await setGroupAdmin(
      session.user.id,
      body.data.userId,
      groupId,
      body.data.isAdmin
    )

    await recordAdminAction({
      actorId: session.user.id,
      action: body.data.isAdmin ? 'GROUP_ADMIN_GRANTED' : 'GROUP_ADMIN_REVOKED',
      groupId,
      targetUserId: body.data.userId,
    })

    return NextResponse.json({ member })
  } catch (error) {
    console.error('Erro ao alterar administrador do grupo:', error)
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 })
    }
    return NextResponse.json(
      { error: 'Falha ao alterar administrador do grupo' },
      { status: 500 }
    )
  }
}
