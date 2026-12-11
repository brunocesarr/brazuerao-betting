import { authOptions } from '@/lib/auth'
import { resolveSeasonYear } from '@/lib/season'
import { existsUser, getUserScore } from '@/repositories/brazuerao.repository'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const existingUser = await existsUser({ id: session.user.id })
    if (!existingUser) {
      throw new Error('Usuário não encontrado')
    }

    const { searchParams } = new URL(request.url)
    const season = await resolveSeasonYear(searchParams.get('season'))
    const scores = await getUserScore(session.user.id, season)
    return NextResponse.json(scores)
  } catch (error) {
    console.error('Erro ao buscar classificação:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar classificação' },
      { status: 500 }
    )
  }
}
