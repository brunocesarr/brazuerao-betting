import { rejectUnlessCron } from '@/lib/admin-auth'
import { runNotificationJob } from '@/lib/notifications'
import { purgeExpiredRateLimits } from '@/lib/rate-limit'
import { runSeasonCron } from '@/lib/season-lifecycle'
import { NextResponse } from 'next/server'

// Closing scores every group. 300 s is the Vercel limit with Fluid Compute
// (Hobby and Pro). Must be a literal: Next.js reads it statically.
export const maxDuration = 300

export const dynamic = 'force-dynamic'

/** Stop starting heavy steps this long before the platform kills us. */
const SAFETY_MARGIN_MS = 20_000

/**
 * Daily job (see vercel.json): lock, close and roll over seasons, then send
 * the push notifications of the day (lib/notifications.ts).
 */
export async function GET(request: Request) {
  const startedAt = Date.now()

  const rejected = rejectUnlessCron(request)
  if (rejected) return rejected

  try {
    const deadlineAt = startedAt + maxDuration * 1000 - SAFETY_MARGIN_MS
    const report = await runSeasonCron(new Date(), { deadlineAt })
    // Housekeeping; never throws.
    const rateLimitsPurged = await purgeExpiredRateLimits()
    // Optional extra: a failure here must not fail the season job.
    const notifications = await runNotificationJob(new Date(), {
      deadlineAt,
    }).catch((error: unknown) => {
      console.error('[season-cron] notifications failed:', error)
      return { error: (error as Error).message ?? 'failed' }
    })

    const result = { ...report, rateLimitsPurged, notifications }
    console.info('[season-cron]', JSON.stringify(result))
    return NextResponse.json(result)
  } catch (error) {
    console.error('[season-cron] failed:', error)
    return NextResponse.json(
      { error: (error as Error).message ?? 'Season cron failed' },
      { status: 500 }
    )
  }
}
