import { rejectUnlessAuthorized } from '@/lib/admin-auth'
import { runSeasonCron } from '@/lib/season-lifecycle'
import { NextResponse } from 'next/server'

// Closing and rollover score every group; allow more than the default.
export const maxDuration = 60

export const dynamic = 'force-dynamic'

/** Daily job (see vercel.json): lock, close and roll over seasons. */
export async function GET(request: Request) {
  const rejected = rejectUnlessAuthorized(request)
  if (rejected) return rejected

  try {
    const report = await runSeasonCron()
    console.info('[season-cron]', JSON.stringify(report))
    return NextResponse.json(report)
  } catch (error) {
    console.error('[season-cron] failed:', error)
    return NextResponse.json(
      { error: (error as Error).message ?? 'Season cron failed' },
      { status: 500 }
    )
  }
}
