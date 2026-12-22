import { authOptions } from '@/lib/auth'
import { updateGroupBodySchema } from '@/lib/group-input'
import { GroupForbiddenError, isGroupOwner } from '@/lib/group-roles'
import { parseSpecialSettings } from '@/lib/special-settings'
import {
  deleteBetGroup,
  existsUser,
  joinBetGroup,
  unfollowBetGroup,
} from '@/repositories/brazuerao.repository'
import { SpecialRulesLockedError } from '@/repositories/group-season.repository'
import {
  GroupDeadlineLockedError,
  updateBetGroup,
} from '@/repositories/user-bet-group.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const { groupId } = await params

    // Only the owner (creator) deletes the group; any other member,
    // including promoted admins, just leaves it.
    if (await isGroupOwner(session.user.id, groupId)) {
      await deleteBetGroup(session.user.id, groupId)
    } else {
      await unfollowBetGroup(session.user.id, groupId)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erro ao deletar grupo:', error)
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 403 }
      )
    }
    return NextResponse.json(
      { success: false, error: 'Falha ao deletar grupo' },
      { status: 500 }
    )
  }
}

export async function POST(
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

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const { groupId } = await params
    const userGroup = await joinBetGroup(session.user.id, groupId)

    return NextResponse.json(userGroup)
  } catch (error) {
    console.error('Erro ao entrar no grupo:', error)
    return NextResponse.json(
      { success: false, error: 'Falha ao entrar no grupo' },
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

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const { groupId } = await params
    const payload = await request.json().catch(() => null)
    const body = updateGroupBodySchema.safeParse(payload)
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }
    const { name, challenge, isPrivate, deadlineAt, allowPublicViewing } =
      body.data

    // Omitted fields leave the season's extra rules as they are.
    const special = parseSpecialSettings(payload)
    if (!special.ok) {
      return NextResponse.json(
        { error: 'Regras extras inválidas', details: special.issues },
        { status: 400 }
      )
    }

    const newUserGroup = await updateBetGroup(
      session.user.id,
      groupId,
      name,
      challenge,
      isPrivate,
      deadlineAt,
      allowPublicViewing,
      special.settings
    )
    return NextResponse.json(newUserGroup)
  } catch (error) {
    console.error('Update error:', error)
    if (error instanceof SpecialRulesLockedError) {
      return NextResponse.json(
        {
          error:
            'As regras extras só podem ser alteradas até o prazo da temporada',
        },
        { status: 409 }
      )
    }
    if (error instanceof GroupDeadlineLockedError) {
      return NextResponse.json(
        {
          error:
            'O prazo já passou e as apostas foram reveladas: ele não pode mais ser alterado',
        },
        { status: 409 }
      )
    }
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Apenas administradores do grupo podem editá-lo' },
        { status: 403 }
      )
    }
    return NextResponse.json({ error: 'Falha na atualizacão' }, { status: 500 })
  }
}
