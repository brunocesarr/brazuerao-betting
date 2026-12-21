import { getActiveSeasonTable } from '@/lib/active-standings'
import { fetchGloboStandings } from '@/lib/globo-esporte'
import { type NextRequest, NextResponse } from 'next/server'

const ALLOWED_ORIGIN =
  process.env.NEXT_PUBLIC_APP_URL ?? 'https://brazuerao-betting.vercel.app'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  Vary: 'Origin',
}

const CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
}

/**
 * GET /api/brazilian-league
 *   Raw live table (array). Used by the betting page to list the teams, so
 *   it is intentionally NOT filtered by season.
 *
 * GET /api/brazilian-league?season=active
 *   `{ year, isFinal, table }` for the active season (see
 *   lib/active-standings, also used by the server-rendered home page).
 */
export async function GET(request: NextRequest) {
  try {
    if (request.nextUrl.searchParams.get('season') === 'active') {
      return NextResponse.json(await getActiveSeasonTable(), {
        headers: { ...CORS_HEADERS, ...CACHE_HEADERS },
      })
    }

    const table = await fetchGloboStandings()

    if (table.length === 0) {
      return NextResponse.json(
        { message: 'No data found' },
        { status: 404, headers: CORS_HEADERS }
      )
    }

    return NextResponse.json(table, {
      headers: { ...CORS_HEADERS, ...CACHE_HEADERS },
    })
  } catch (error) {
    console.error('[brazilian-league]', error)
    return NextResponse.json(
      { message: 'Internal Error' },
      { status: 500, headers: CORS_HEADERS }
    )
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}
