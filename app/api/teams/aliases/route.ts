import { prisma } from '@/lib/prisma'
import { aliasPairsOf } from '@/lib/teams'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Alias pairs [alternative spelling, canonical name] from the Team table,
 * for the browser's name comparisons (utils/team-name.utils.ts). Public:
 * team spellings are not secret.
 */
export async function GET() {
  try {
    const teams = await prisma.team.findMany({
      select: { name: true, aliases: true },
    })
    return NextResponse.json(
      { aliases: aliasPairsOf(teams) },
      { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } }
    )
  } catch (error) {
    console.error('Erro ao buscar apelidos dos times:', error)
    // Built-in aliases still work on the client: answer an empty list.
    return NextResponse.json({ aliases: [] })
  }
}
