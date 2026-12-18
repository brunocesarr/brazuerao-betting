import { authOptions } from '@/lib/auth'
import {
  getInvitePreview,
  InviteNotFoundError,
  InviteRejectedError,
  joinByInviteCode,
} from '@/repositories/user-bet-group.repository'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

/** Public preview of an invite link (group name and member count only). */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params
    const preview = await getInvitePreview(code)
    if (!preview) {
      return NextResponse.json({ error: 'Convite inválido' }, { status: 404 })
    }
    return NextResponse.json(preview)
  } catch (error) {
    console.error('Erro ao ler convite:', error)
    return NextResponse.json(
      { error: 'Falha ao ler o convite' },
      { status: 500 }
    )
  }
}

/** Joins the group through the link (signed-in users only). */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const { code } = await params
    const result = await joinByInviteCode(session.user.id, code)
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof InviteNotFoundError) {
      return NextResponse.json({ error: 'Convite inválido' }, { status: 404 })
    }
    if (error instanceof InviteRejectedError) {
      return NextResponse.json(
        { error: 'Um administrador recusou sua entrada neste grupo' },
        { status: 403 }
      )
    }
    console.error('Erro ao entrar pelo convite:', error)
    return NextResponse.json(
      { error: 'Falha ao entrar no grupo' },
      { status: 500 }
    )
  }
}
