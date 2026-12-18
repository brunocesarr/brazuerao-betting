import { authOptions } from '@/lib/auth'
import { specialPickErrorResponse } from '@/lib/special-pick-http'
import {
  contestSpecialPick,
  withdrawContest,
} from '@/repositories/special-pick.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const bodySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Explique o motivo da contestação')
    .max(300, 'O motivo deve ter no máximo 300 caracteres'),
})

/** A member contests another member's bonus pick (score is unchanged). */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ pickId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const body = bodySchema.safeParse(await request.json().catch(() => null))
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }

    const { pickId } = await params
    await contestSpecialPick(session.user.id, pickId, body.data.reason)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erro ao contestar aposta extra:', error)
    return (
      specialPickErrorResponse(error) ??
      NextResponse.json({ error: 'Falha ao contestar' }, { status: 500 })
    )
  }
}

/** The member withdraws their own contest. */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ pickId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const { pickId } = await params
    await withdrawContest(session.user.id, pickId)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erro ao retirar contestação:', error)
    return (
      specialPickErrorResponse(error) ??
      NextResponse.json(
        { error: 'Falha ao retirar a contestação' },
        { status: 500 }
      )
    )
  }
}
