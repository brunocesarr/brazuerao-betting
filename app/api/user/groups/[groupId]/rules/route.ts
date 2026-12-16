import { authOptions } from '@/lib/auth'
import { assertGroupManager, GroupForbiddenError } from '@/lib/group-roles'
import { groupRulesSchema } from '@/lib/rule-schemas'
import {
  getGroupRuleSettings,
  InvalidRulesError,
  setGroupRules,
} from '@/repositories/rule-admin.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ groupId: string }> }

/** Group ADMIN/ROOT only. Returns an error response or null. */
async function authorize(groupId: string) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }
  try {
    await assertGroupManager(session.user.id, groupId)
    return null
  } catch (error) {
    if (error instanceof GroupForbiddenError) {
      return NextResponse.json(
        { error: 'Apenas administradores do grupo podem alterar as regras' },
        { status: 403 }
      )
    }
    throw error
  }
}

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { groupId } = await params
    const denied = await authorize(groupId)
    if (denied) return denied

    return NextResponse.json(await getGroupRuleSettings(groupId), {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    console.error('Erro ao buscar regras do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar as regras do grupo' },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const { groupId } = await params
    const denied = await authorize(groupId)
    if (denied) return denied

    const body = groupRulesSchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) {
      return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 })
    }

    return NextResponse.json(await setGroupRules(groupId, body.data.ruleIds))
  } catch (error) {
    if (error instanceof InvalidRulesError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('Erro ao salvar regras do grupo:', error)
    return NextResponse.json(
      { error: 'Falha ao salvar as regras do grupo' },
      { status: 500 }
    )
  }
}
