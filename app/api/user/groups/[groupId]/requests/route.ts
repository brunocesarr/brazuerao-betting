import { memberStatusAction, recordAdminAction } from '@/lib/admin-audit'
import { authOptions } from '@/lib/auth'
import { GroupForbiddenError } from '@/lib/group-roles'
import {
  existsUser,
  getCurrentRequestsByGroupId,
  updateUserBetGroup,
} from '@/repositories/brazuerao.repository'
import {
  InvalidRequestStatusError,
  MemberLockedError,
  NotRejectedError,
  unblockMember,
} from '@/repositories/request-status.repository'
import { type CurrentRequestBetGroupAPIResponse } from '@/types/api'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const patchBodySchema = z.object({
  userId: z.string().min(1),
  statusId: z.string().min(1),
})

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const { groupId } = await params
    const currentRequests: CurrentRequestBetGroupAPIResponse[] =
      await getCurrentRequestsByGroupId(session.user.id, groupId)

    return Response.json({
      requests: currentRequests,
    })
  } catch (error) {
    console.error('Erro ao buscar solicitações do grupo:', error)
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Apenas administradores do grupo podem ver solicitações' },
        { status: 403 }
      )
    }
    return NextResponse.json(
      { error: 'Falha ao buscar solicitações do grupo' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Não autorizado' },
        { status: 401 }
      )
    }

    const body = patchBodySchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Dados inválidos',
          details: body.error.issues,
        },
        { status: 400 }
      )
    }

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const { groupId } = await params
    const userGroup = await updateUserBetGroup(
      session.user.id,
      body.data.userId,
      groupId,
      body.data.statusId
    )

    await recordAdminAction({
      actorId: session.user.id,
      action: await memberStatusAction(body.data.statusId),
      groupId,
      targetUserId: body.data.userId,
    })

    return NextResponse.json({
      request: userGroup,
    })
  } catch (error) {
    console.error('Erro ao atualizar grupo de aposta do usuário:', error)
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 403 }
      )
    }
    if (error instanceof MemberLockedError) {
      return NextResponse.json(
        {
          success: false,
          error:
            'O prazo já passou: participantes aprovados não podem mais ser removidos até o bolão ser finalizado',
        },
        { status: 409 }
      )
    }
    if (error instanceof InvalidRequestStatusError) {
      return NextResponse.json(
        { success: false, error: 'Status de solicitação inválido' },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { success: false, error: 'Falha ao atualizar grupo de aposta' },
      { status: 500 }
    )
  }
}

const deleteBodySchema = z.object({ userId: z.string().min(1) })

/** Lifts a rejection: the person may ask to join (or use the link) again. */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = deleteBodySchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }

    const { groupId } = await params
    await unblockMember(session.user.id, body.data.userId, groupId)
    await recordAdminAction({
      actorId: session.user.id,
      action: 'MEMBER_UNBLOCKED',
      groupId,
      targetUserId: body.data.userId,
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Apenas administradores do grupo podem desbloquear' },
        { status: 403 }
      )
    }
    if (error instanceof NotRejectedError) {
      return NextResponse.json(
        { error: 'Esta pessoa não está bloqueada no grupo' },
        { status: 404 }
      )
    }
    console.error('Erro ao desbloquear participante:', error)
    return NextResponse.json(
      { error: 'Falha ao desbloquear participante' },
      { status: 500 }
    )
  }
}
