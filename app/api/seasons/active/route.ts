import { getActiveSeason } from '@/lib/season'
import { NextResponse } from 'next/server'

export async function GET() {
  try {
    const season = await getActiveSeason()
    if (!season) {
      return NextResponse.json(
        { error: 'Nenhuma temporada configurada' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      year: season.year,
      status: season.status,
      betsCloseAt: season.betsCloseAt,
    })
  } catch (error) {
    console.error('Erro ao buscar temporada ativa:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar temporada ativa' },
      { status: 500 }
    )
  }
}
