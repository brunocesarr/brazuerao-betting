import { adminActorOf, recordAdminAction } from '@/lib/admin-audit'
import { rejectUnlessAdmin } from '@/lib/admin-auth'
import { ruleInputSchema } from '@/lib/rule-schemas'
import {
  deleteScoringRule,
  RuleNotFoundError,
  updateScoringRule,
} from '@/repositories/rule-admin.repository'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ ruleId: string }> }

const notFound = () =>
  NextResponse.json({ error: 'Regra não encontrada' }, { status: 404 })

/** Edits create a new version; the old one stays frozen in history. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const denied = await rejectUnlessAdmin(request)
  if (denied) return denied

  const body = ruleInputSchema.safeParse(await request.json().catch(() => null))
  if (!body.success) {
    return NextResponse.json(
      {
        error: body.error.issues[0]?.message ?? 'Dados inválidos',
        details: body.error.issues,
      },
      { status: 400 }
    )
  }

  try {
    const { ruleId } = await params
    const result = await updateScoringRule(ruleId, body.data)
    await recordAdminAction({
      actorId: await adminActorOf(),
      action: 'RULE_UPDATED',
      targetId: ruleId,
      targetName: body.data.description,
      details: { ...body.data, newRuleId: result.rule.id },
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof RuleNotFoundError) return notFound()
    console.error('Erro ao editar regra:', error)
    return NextResponse.json(
      { error: 'Falha ao editar regra' },
      { status: 500 }
    )
  }
}

/** Soft delete: groups stop using it from now on, history is kept. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const denied = await rejectUnlessAdmin(request)
  if (denied) return denied

  try {
    const { ruleId } = await params
    const result = await deleteScoringRule(ruleId)
    await recordAdminAction({
      actorId: await adminActorOf(),
      action: 'RULE_DELETED',
      targetId: ruleId,
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof RuleNotFoundError) return notFound()
    console.error('Erro ao excluir regra:', error)
    return NextResponse.json(
      { error: 'Falha ao excluir regra' },
      { status: 500 }
    )
  }
}
