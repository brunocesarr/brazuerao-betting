import { sendOpsAlert as deliverAlert } from '@/lib/alerts'

/**
 * Operational alerts for the maintainer (scraper broken, etc.).
 *
 * @deprecated Thin wrapper kept for existing callers (lib/globo-esporte.ts).
 * New code should use `sendOpsAlert` from '@/lib/alerts'.
 *
 * Throttled to one webhook call per key per hour across ALL serverless
 * instances (shared counter in Postgres), so a long outage no longer sends
 * one alert per cold instance. Always logs. Never throws.
 */
const THROTTLE_SECONDS = 60 * 60

export async function sendOpsAlert(key: string, message: string) {
  await deliverAlert({
    level: 'error',
    source: key,
    message,
    throttle: { key, windowSeconds: THROTTLE_SECONDS },
  })
}
