import { recordAdminAction } from '@/lib/admin-audit'
import { authOptions } from '@/lib/auth'
import { GroupForbiddenError } from '@/lib/group-roles'
import { SeasonClosedError } from '@/lib/season'
import {
  closeGroupBets,
  GroupBetsClosedError,
} from '@/repositories/user-bet-group.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

/** Closes the group's bets for the active season now (ADMIN/ROOT only). */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const { groupId } = await params
    const group = await closeGroupBets(session.user.id, groupId)
    await recordAdminAction({
      actorId: session.user.id,
      action: 'GROUP_BETS_CLOSED',
      groupId,
      details: { deadlineAt: group.deadlineAt },
    })

    return NextResponse.json(group)
  } catch (error) {
    console.error('Erro ao encerrar apostas do grupo:', error)
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Apenas administradores do grupo podem encerrar as apostas' },
        { status: 403 }
      )
    }
    if (error instanceof GroupBetsClosedError) {
      return NextResponse.json(
        { error: 'As apostas deste grupo já estão encerradas' },
        { status: 409 }
      )
    }
    if (error instanceof SeasonClosedError) {
      return NextResponse.json(
        { error: 'A temporada atual não está aberta para apostas' },
        { status: 409 }
      )
    }
    return NextResponse.json(
      { error: 'Falha ao encerrar as apostas do grupo' },
      { status: 500 }
    )
  }
}
