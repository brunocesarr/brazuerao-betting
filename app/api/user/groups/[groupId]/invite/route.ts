import { authOptions } from '@/lib/auth'
import { GroupForbiddenError } from '@/lib/group-roles'
import { getOrCreateInviteCode } from '@/repositories/user-bet-group.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

/**
 * Invite link code of a group (ADMIN/ROOT only). Created on first call.
 * Send `{ "rotate": true }` to replace it and invalidate the old link.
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

    const { groupId } = await params
    const body = await request.json().catch(() => ({}))
    const code = await getOrCreateInviteCode(
      session.user.id,
      groupId,
      body?.rotate === true
    )

    return NextResponse.json({ code })
  } catch (error) {
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Apenas administradores do grupo podem convidar por link' },
        { status: 403 }
      )
    }
    console.error('Erro ao gerar convite do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao gerar o convite' },
      { status: 500 }
    )
  }
}
