import { getSeasonTeams } from '@/lib/season-teams'
import { NextResponse } from 'next/server'

/** Teams of the active season, for the betting page (public). */
export async function GET() {
  try {
    return NextResponse.json(await getSeasonTeams(), {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    })
  } catch (error) {
    console.error('Erro ao buscar os times da temporada:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar os times da temporada' },
      { status: 500 }
    )
  }
}
