import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'

/** One season, with the frozen final league table once it has finished. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ year: string }> }
) {
  try {
    const year = parseInt((await params).year)
    if (!Number.isInteger(year)) {
      return NextResponse.json({ error: 'Ano inválido' }, { status: 400 })
    }

    const season = await prisma.season.findUnique({ where: { year } })
    if (!season) {
      return NextResponse.json(
        { error: 'Temporada não encontrada' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      year: season.year,
      status: season.status,
      betsCloseAt: season.betsCloseAt,
      closedAt: season.closedAt,
      finalStandings:
        season.status === 'FINISHED' ? season.finalStandings : null,
    })
  } catch (error) {
    console.error('Erro ao buscar temporada:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar temporada' },
      { status: 500 }
    )
  }
}
