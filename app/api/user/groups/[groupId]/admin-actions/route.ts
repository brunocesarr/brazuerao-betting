import { listGroupAdminActions } from '@/lib/admin-audit'
import { authOptions } from '@/lib/auth'
import { assertGroupManager, GroupForbiddenError } from '@/lib/group-roles'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * The group's admin log, newest first (group ADMIN/ROOT only).
 * `?before=<ISO date>` pages back.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const { groupId } = await params
    await assertGroupManager(session.user.id, groupId)

    const beforeParam = new URL(request.url).searchParams.get('before')
    const before = beforeParam ? new Date(beforeParam) : undefined
    const actions = await listGroupAdminActions(groupId, {
      before: before && !Number.isNaN(before.getTime()) ? before : undefined,
    })

    return NextResponse.json(
      { actions },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (error) {
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Apenas administradores do grupo podem ver o histórico' },
        { status: 403 }
      )
    }
    console.error('Erro ao buscar o histórico de ações do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar o histórico de ações' },
      { status: 500 }
    )
  }
}
