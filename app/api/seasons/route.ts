import { rejectUnlessCron } from '@/lib/admin-auth'
import { purgeExpiredRateLimits } from '@/lib/rate-limit'
import { runSeasonCron } from '@/lib/season-lifecycle'
import { NextResponse } from 'next/server'

// Closing and rollover score every group; allow more than the default.
export const maxDuration = 60

export const dynamic = 'force-dynamic'

/**
 * Daily job (see vercel.json): lock, close and roll over seasons, then drop
 * expired rate-limit counters (housekeeping, never fails the job).
 */
export async function GET(request: Request) {
  const rejected = rejectUnlessCron(request)
  if (rejected) return rejected

  try {
    const report = await runSeasonCron()
    const purgedRateLimits = await purgeExpiredRateLimits()
    console.info(
      '[season-cron]',
      JSON.stringify({ ...report, purgedRateLimits })
    )
    return NextResponse.json({ ...report, purgedRateLimits })
  } catch (error) {
    console.error('[season-cron] failed:', error)
    return NextResponse.json(
      { error: (error as Error).message ?? 'Season cron failed' },
      { status: 500 }
    )
  }
}
