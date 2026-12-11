import { fetchGloboStandings } from '@/lib/globo-esporte'
import { NextResponse } from 'next/server'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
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

    return NextResponse.json(table)
  } catch (error) {
    console.error(error)
    return NextResponse.json(
      { message: 'Internal Error', Error: (error as Error).message },
      { status: 500, headers: CORS_HEADERS }
    )
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 200, headers: CORS_HEADERS })
}
