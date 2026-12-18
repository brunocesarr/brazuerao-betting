import { fetchGloboStandings } from '@/lib/globo-esporte'
import { getActiveSeasonYear, getSeasonByYear } from '@/lib/season'
import { isTableComplete } from '@/lib/season-lifecycle'
import { getStandings } from '@/lib/standings'
import { type TeamPositionAPIResponse } from '@/types/api'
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
 * Table for the active season, as shown on the home page:
 * - the live table once the season's league has started;
 * - while the source still shows last year's final table (between the
 *   rollover and the first round), the previous season's frozen final
 *   table, labelled with its own year;
 * - the frozen table when the active season is already FINISHED.
 */
async function activeSeasonTable(): Promise<{
  year: number
  isFinal: boolean
  table: TeamPositionAPIResponse[]
}> {
  const year = await getActiveSeasonYear()
  const table = await getStandings(year)

  if (table.length > 0) {
    return { year, isFinal: isTableComplete(table), table }
  }

  const previous = await getSeasonByYear(year - 1)
  const frozen = previous?.finalStandings as TeamPositionAPIResponse[] | null
  if (
    previous?.status === 'FINISHED' &&
    Array.isArray(frozen) &&
    frozen.length > 0
  ) {
    return { year: year - 1, isFinal: true, table: frozen }
  }

  return { year, isFinal: false, table: [] }
}

/**
 * GET /api/brazilian-league
 *   Raw live table (array). Used by the betting page to list the teams, so
 *   it is intentionally NOT filtered by season.
 *
 * GET /api/brazilian-league?season=active
 *   `{ year, isFinal, table }` for the active season (see activeSeasonTable).
 */
export async function GET(request: NextRequest) {
  try {
    if (request.nextUrl.searchParams.get('season') === 'active') {
      return NextResponse.json(await activeSeasonTable(), {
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
