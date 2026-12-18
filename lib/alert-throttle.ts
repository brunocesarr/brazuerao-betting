import { prisma } from '@/lib/prisma'

/**
 * Cross-instance throttle for operational alerts.
 *
 * Serverless instances share no memory, so a per-instance throttle lets
 * every cold instance send its own alert during a long outage. This one
 * reuses the RateLimit table (one atomic upsert, database clock): the first
 * call in a window gets `true`, the others `false`. Expired rows are purged
 * by the daily cron (purgeExpiredRateLimits), like the login counters.
 *
 * If the database is unreachable it falls back to an in-memory window, so
 * alerts still go out (at worst one per instance, as before).
 */

const KEY_PREFIX = 'alert:'
const MEMORY_MAX_KEYS = 1_000

const memory = new Map<string, number>()

function shouldSendInMemory(key: string, windowSeconds: number): boolean {
  const now = Date.now()
  const last = memory.get(key)
  if (last !== undefined && now - last < windowSeconds * 1000) return false

  if (memory.size >= MEMORY_MAX_KEYS) {
    const oldest = memory.keys().next().value
    if (oldest !== undefined) memory.delete(oldest)
  }
  memory.set(key, now)
  return true
}

/** True when this is the first alert for `key` in the current window. */
export async function shouldSendAlert(
  key: string,
  windowSeconds: number
): Promise<boolean> {
  const dbKey = `${KEY_PREFIX}${key}`

  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimit" ("key", "count", "windowStart", "expiresAt")
      VALUES (
        ${dbKey},
        1,
        now(),
        now() + make_interval(secs => ${windowSeconds}::double precision)
      )
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN "RateLimit"."expiresAt" <= now() THEN 1
          ELSE "RateLimit"."count" + 1
        END,
        "windowStart" = CASE
          WHEN "RateLimit"."expiresAt" <= now() THEN now()
          ELSE "RateLimit"."windowStart"
        END,
        "expiresAt" = CASE
          WHEN "RateLimit"."expiresAt" <= now() THEN EXCLUDED."expiresAt"
          ELSE "RateLimit"."expiresAt"
        END
      RETURNING "count"`

    return Number(rows[0]?.count) === 1
  } catch (error) {
    console.warn('[alert-throttle] database unavailable, using memory', error)
    return shouldSendInMemory(dbKey, windowSeconds)
  }
}
