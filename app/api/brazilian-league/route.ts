import { fetchGloboStandings } from '@/lib/globo-esporte'
import { NextResponse } from 'next/server'

const ALLOWED_ORIGIN =
  process.env.NEXT_PUBLIC_APP_URL ?? 'https://brazuerao-betting.vercel.app'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  Vary: 'Origin',
}

export async function GET() {
  try {
    const table = await fetchGloboStandings()

    if (table.length === 0) {
      return NextResponse.json(
        { message: 'No data found' },
        { status: 404, headers: CORS_HEADERS }
      )
    }

    return NextResponse.json(table, {
      headers: {
        ...CORS_HEADERS,
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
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
