import { authOptions } from '@/lib/auth'
import { createGroupBodySchema } from '@/lib/group-input'
import { parseSpecialSettings } from '@/lib/special-settings'
import {
  createNewBetGroup,
  existsUser,
  getUserGroups,
} from '@/repositories/brazuerao.repository'
import { NO_SPECIAL_RULES } from '@/repositories/group-season.repository'
import { InvalidGroupRulesError } from '@/repositories/user-bet-group.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const userGroups = await getUserGroups(session.user.id)
    return Response.json({
      groups: userGroups,
    })
  } catch (error) {
    console.error('Erro ao buscar grupos do usuário:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar grupos do usuário' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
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

    const payload = await request.json().catch(() => null)
    const body = createGroupBodySchema.safeParse(payload)
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }
    const {
      name,
      challenge,
      isPrivate,
      deadlineAt,
      allowPublicViewing,
      rules,
    } = body.data

    const special = parseSpecialSettings(payload)
    if (!special.ok) {
      return NextResponse.json(
        { error: 'Regras extras inválidas', details: special.issues },
        { status: 400 }
      )
    }

    const newUserGroup = await createNewBetGroup(
      session.user.id,
      name,
      challenge,
      isPrivate,
      deadlineAt,
      allowPublicViewing,
      rules,
      { ...NO_SPECIAL_RULES, ...special.settings }
    )
    return NextResponse.json(newUserGroup)
  } catch (error) {
    if (error instanceof InvalidGroupRulesError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('Erro ao criar grupo:', error)
    return NextResponse.json({ error: 'Falha ao criar grupo' }, { status: 500 })
  }
}
