import { effectiveSeasonStatus, getActiveSeason } from '@/lib/season'
import { openSeasonIfDue } from '@/lib/season-lifecycle'
import { NextResponse } from 'next/server'

// Depends on the current date (bets open on Jan 1): never serve it cached.
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const now = new Date()
    let season = await getActiveSeason()

    // From 00:00 BRT on Jan 1 the new season opens on the first visit,
    // without waiting for the daily cron.
    if (await openSeasonIfDue(now, season)) {
      season = await getActiveSeason()
    }

    if (!season) {
      return NextResponse.json(
        { error: 'Nenhuma temporada configurada' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      year: season.year,
      // A season whose year has not started is reported as UPCOMING, so the
      // UI (home and betting page) shows bets as not open yet.
      status: effectiveSeasonStatus(season, now),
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
