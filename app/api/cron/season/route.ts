import { rejectUnlessCron } from '@/lib/admin-auth'
import { purgeExpiredRateLimits } from '@/lib/rate-limit'
import { runSeasonCron } from '@/lib/season-lifecycle'
import { NextResponse } from 'next/server'

// Closing scores every group. 300 s is the Vercel limit with Fluid Compute
// (Hobby and Pro). Must be a literal: Next.js reads it statically.
export const maxDuration = 300

export const dynamic = 'force-dynamic'

/** Stop starting heavy steps this long before the platform kills us. */
const SAFETY_MARGIN_MS = 20_000

/** Daily job (see vercel.json): lock, close and roll over seasons. */
export async function GET(request: Request) {
  const startedAt = Date.now()

  const rejected = rejectUnlessCron(request)
  if (rejected) return rejected

  try {
    const report = await runSeasonCron(new Date(), {
      deadlineAt: startedAt + maxDuration * 1000 - SAFETY_MARGIN_MS,
    })
    // Housekeeping; never throws.
    const rateLimitsPurged = await purgeExpiredRateLimits()

    console.info(
      '[season-cron]',
      JSON.stringify({ ...report, rateLimitsPurged })
    )
    return NextResponse.json({ ...report, rateLimitsPurged })
  } catch (error) {
    console.error('[season-cron] failed:', error)
    return NextResponse.json(
      { error: (error as Error).message ?? 'Season cron failed' },
      { status: 500 }
    )
  }
}
