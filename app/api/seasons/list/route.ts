import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'

/** Every season the site has run, newest first (for season selectors). */
export async function GET() {
  try {
    const seasons = await prisma.season.findMany({
      orderBy: { year: 'desc' },
      select: { year: true, status: true, betsCloseAt: true, closedAt: true },
    })
    return NextResponse.json({ seasons })
  } catch (error) {
    console.error('Erro ao listar temporadas:', error)
    return NextResponse.json(
      { error: 'Falha ao listar temporadas' },
      { status: 500 }
    )
  }
}
