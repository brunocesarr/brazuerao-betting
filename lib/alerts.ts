import { shouldSendAlert } from '@/lib/alert-throttle'

/**
 * Operational alerts: problems that need a human (scraper broken, season
 * stuck, data drift). Always logged; also POSTed to ALERT_WEBHOOK_URL when
 * set. The payload carries `text` (Slack, Google Chat, Mattermost) and
 * `content` (Discord), so any of them works without extra config.
 *
 * Optional `throttle`: at most one webhook call per key and window across
 * ALL serverless instances (lib/alert-throttle.ts). Logging is never
 * throttled.
 *
 * Never throws: an alerting failure must not break the job that raised it.
 */

export type AlertLevel = 'warning' | 'error'

export interface AlertThrottle {
  /** Alerts sharing a key share the window, e.g. "globo-esporte". */
  key: string
  windowSeconds: number
}

export interface OpsAlert {
  level: AlertLevel
  /** Where it came from, e.g. "season-cron". */
  source: string
  message: string
  details?: unknown
  throttle?: AlertThrottle
}

const WEBHOOK_TIMEOUT_MS = 5_000

/** Discord rejects messages above 2000 characters. */
const MAX_MESSAGE_LENGTH = 1_900

const format = (alert: OpsAlert) => {
  const line = `⚠️ Brazuerão [${alert.level.toUpperCase()}] [${alert.source}] ${alert.message}`
  return line.length > MAX_MESSAGE_LENGTH
    ? `${line.slice(0, MAX_MESSAGE_LENGTH - 1)}…`
    : line
}

/** Logs the alert and forwards it to the webhook. Resolves to true if sent. */
export async function sendOpsAlert(alert: OpsAlert): Promise<boolean> {
  const line = format(alert)
  const log = alert.level === 'error' ? console.error : console.warn
  if (alert.details === undefined) log(line)
  else log(line, alert.details)

  const url = process.env.ALERT_WEBHOOK_URL
  if (!url) return false

  try {
    if (
      alert.throttle &&
      !(await shouldSendAlert(alert.throttle.key, alert.throttle.windowSeconds))
    ) {
      return false
    }
  } catch (error) {
    // shouldSendAlert does not throw, but never let alerting break a job.
    console.error('[alerts] throttle check failed', error)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: line, content: line }),
      signal: controller.signal,
    })
    if (!response.ok) {
      console.error(`[alerts] webhook answered HTTP ${response.status}`)
      return false
    }
    return true
  } catch (error) {
    console.error('[alerts] webhook call failed', error)
    return false
  } finally {
    clearTimeout(timer)
  }
}
