import { adminActorOf, recordAdminAction } from '@/lib/admin-audit'
import { rejectUnlessAdmin } from '@/lib/admin-auth'
import { createRuleSchema } from '@/lib/rule-schemas'
import {
  createScoringRule,
  listRulesForAdmin,
} from '@/repositories/rule-admin.repository'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const denied = await rejectUnlessAdmin(request)
  if (denied) return denied

  try {
    return NextResponse.json(
      { rules: await listRulesForAdmin() },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (error) {
    console.error('Erro ao listar regras (admin):', error)
    return NextResponse.json(
      { error: 'Falha ao listar regras' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const denied = await rejectUnlessAdmin(request)
  if (denied) return denied

  const body = createRuleSchema.safeParse(
    await request.json().catch(() => null)
  )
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
    const { linkToAllGroups, ...input } = body.data
    const result = await createScoringRule(input, { linkToAllGroups })
    await recordAdminAction({
      actorId: await adminActorOf(),
      action: 'RULE_CREATED',
      targetId: result.rule.id,
      targetName: input.description,
      details: { ...input, linkToAllGroups: linkToAllGroups ?? false },
    })
    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar regra:', error)
    return NextResponse.json({ error: 'Falha ao criar regra' }, { status: 500 })
  }
}
