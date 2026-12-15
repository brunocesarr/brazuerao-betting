/**
 * Operational alerts for the maintainer (scraper broken, etc.).
 * Posts to ALERT_WEBHOOK_URL (Discord or Slack incoming webhook). Without
 * it, only logs. Throttled per key and per instance, so an outage does
 * not flood the channel (serverless may still send one per instance).
 */
const THROTTLE_MS = 60 * 60 * 1000
const TIMEOUT_MS = 5_000
const MAX_LENGTH = 1_900 // Discord limit is 2000 characters

const lastSentAt = new Map<string, number>()

export async function sendOpsAlert(key: string, message: string) {
  console.error(`[ops-alert] ${key}: ${message}`)

  const url = process.env.ALERT_WEBHOOK_URL
  if (!url) return

  const now = Date.now()
  if (now - (lastSentAt.get(key) ?? 0) < THROTTLE_MS) return
  lastSentAt.set(key, now)

  const text = `⚠️ Brazuerão [${key}] ${message}`.slice(0, MAX_LENGTH)

  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // `content` for Discord, `text` for Slack; each ignores the other.
      body: JSON.stringify({ content: text, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    console.warn('[ops-alert] webhook failed', error)
  }
}
