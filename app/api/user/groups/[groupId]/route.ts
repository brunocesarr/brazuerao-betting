import {
  diffSettings,
  readGroupSettings,
  recordAdminAction,
  settingsSnapshotOf,
} from '@/lib/admin-audit'
import { authOptions } from '@/lib/auth'
import { updateGroupBodySchema } from '@/lib/group-input'
import { GroupForbiddenError } from '@/lib/group-roles'
import { getActiveSeasonYear } from '@/lib/season'
import { parseSecondHalfSettings } from '@/lib/second-half-settings'
import { parseSpecialSettings } from '@/lib/special-settings'
import {
  deleteBetGroup,
  existsUser,
  joinBetGroup,
} from '@/repositories/brazuerao.repository'
import { SpecialRulesLockedError } from '@/repositories/group-season.repository'
import {
  GroupDeadlineLockedError,
  GroupNameMismatchError,
  leaveBetGroup,
  MembershipRejectedError,
  NoSuccessorError,
  SecondHalfSettingsError,
  updateBetGroup,
} from '@/repositories/user-bet-group.repository'
import { SECOND_HALF_ISSUE_MESSAGES } from '@/utils/second-half.utils'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const deleteBodySchema = z.object({
  // The group's name, typed by the owner to confirm.
  confirmName: z.string().trim().min(1).max(200),
})

/**
 * Leaves the group (default). The owner hands it over to another member
 * first. `?action=delete` deletes the group instead: owner only, with
 * `{ "confirmName": "<group name>" }`.
 */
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
    const action = new URL(request.url).searchParams.get('action')

    if (action === 'delete') {
      const body = deleteBodySchema.safeParse(
        await request.json().catch(() => null)
      )
      if (!body.success) {
        return NextResponse.json(
          { success: false, error: 'Digite o nome do grupo para confirmar' },
          { status: 400 }
        )
      }
      await deleteBetGroup(session.user.id, groupId, body.data.confirmName)
      return NextResponse.json({ success: true, deleted: true })
    }

    const result = await leaveBetGroup(session.user.id, groupId)
    return NextResponse.json({ success: true, ...(result ?? {}) })
  } catch (error) {
    console.error('Erro ao sair/excluir grupo:', error)
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        {
          success: false,
          error: 'Apenas o criador do grupo pode excluí-lo',
        },
        { status: 403 }
      )
    }
    if (error instanceof GroupNameMismatchError) {
      return NextResponse.json(
        {
          success: false,
          error: 'O nome digitado não confere com o nome do grupo',
        },
        { status: 400 }
      )
    }
    if (error instanceof NoSuccessorError) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Você é o único participante aprovado: não há para quem passar o grupo. Para sair, exclua o grupo.',
        },
        { status: 409 }
      )
    }
    return NextResponse.json(
      { success: false, error: 'Falha ao sair do grupo' },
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
    if (error instanceof MembershipRejectedError) {
      return NextResponse.json(
        {
          success: false,
          error: 'Um administrador recusou sua entrada neste grupo',
        },
        { status: 403 }
      )
    }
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

    // Omitted fields leave the second-half mini-bolão as it is.
    const secondHalf = parseSecondHalfSettings(payload)
    if (!secondHalf.ok) {
      return NextResponse.json(
        {
          error: 'Mini-bolão do 2º turno inválido',
          details: secondHalf.issues,
        },
        { status: 400 }
      )
    }

    // Read before the edit, for the admin log (only what changed is kept).
    const year = await getActiveSeasonYear()
    const before = await readGroupSettings(groupId, year)

    const newUserGroup = await updateBetGroup(
      session.user.id,
      groupId,
      name,
      challenge,
      isPrivate,
      deadlineAt,
      allowPublicViewing,
      special.settings,
      secondHalf.settings
    )

    if (before) {
      const changes = diffSettings(before, settingsSnapshotOf(newUserGroup))
      if (Object.keys(changes).length > 0) {
        await recordAdminAction({
          actorId: session.user.id,
          action: 'GROUP_SETTINGS_UPDATED',
          groupId,
          season: year,
          details: { changes },
        })
      }
    }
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
    if (error instanceof SecondHalfSettingsError) {
      return NextResponse.json(
        { error: SECOND_HALF_ISSUE_MESSAGES[error.issue], code: error.issue },
        { status: error.issue === 'LOCKED' ? 409 : 400 }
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
