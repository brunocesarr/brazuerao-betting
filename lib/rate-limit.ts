import { prisma } from '@/lib/prisma'
import { createHash, createHmac } from 'crypto'

/**
 * Fixed-window rate limiter stored in Postgres (RateLimit table).
 *
 * Serverless instances do not share memory, so an in-memory counter would
 * differ per instance and reset on every cold start. One atomic upsert per
 * check keeps the count right across instances, with no new infrastructure.
 * Identifiers (IPs, emails) are stored as keyed hashes, never in plain text.
 *
 * Fails open: if the database call fails, the request is allowed and the
 * error is logged. A limiter problem must not take login down (and login
 * needs the same database anyway).
 *
 * All timestamps are computed by the database in UTC, so app-server clocks
 * and the session time zone never matter.
 */

export interface RateLimitRule {
  /** Attempts allowed per window. */
  limit: number
  windowSeconds: number
}

export interface RateLimitResult {
  allowed: boolean
  /** Attempts counted in the current window, including this one. */
  count: number
  remaining: number
  /** Seconds until the current window resets. */
  retryAfterSeconds: number
}

/** Every limit in one place. */
export const RATE_LIMITS = {
  /** Every login attempt from one IP. */
  loginPerIp: { limit: 20, windowSeconds: 15 * 60 },
  /** Login attempts on one email; cleared after a successful login. */
  loginPerEmail: { limit: 5, windowSeconds: 15 * 60 },
  /** Sign-up attempts from one IP. */
  registerPerIp: { limit: 10, windowSeconds: 60 * 60 },
} satisfies Record<string, RateLimitRule>

type HeaderBag =
  Headers | Record<string, string | string[] | undefined> | null | undefined

const readHeader = (headers: HeaderBag, name: string): string | undefined => {
  if (!headers) return undefined
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name) ?? undefined
  }
  const value = (headers as Record<string, string | string[] | undefined>)[name]
  return Array.isArray(value) ? value[0] : value
}

/**
 * Client IP from proxy headers. On Vercel the platform sets these (it
 * overwrites x-forwarded-for instead of appending), so they can be trusted.
 * Behind another proxy, make sure it overwrites them too, otherwise clients
 * can spoof their IP. Requests without any of them share one bucket.
 */
export function getClientIp(headers: HeaderBag): string {
  for (const name of [
    'x-vercel-forwarded-for',
    'x-real-ip',
    'x-forwarded-for',
  ]) {
    const ip = readHeader(headers, name)?.split(',')[0]?.trim()
    if (ip) return ip
  }
  return 'unknown'
}

/** Local/e2e escape hatch; ignored in production. */
const isDisabled = () =>
  process.env.RATE_LIMIT_DISABLED === 'true' &&
  process.env.NODE_ENV !== 'production'

/** Keyed hash: the table never holds emails or IPs in plain text. */
const hashIdentifier = (identifier: string) => {
  const value = identifier.trim().toLowerCase()
  const secret = process.env.NEXTAUTH_SECRET
  return secret
    ? createHmac('sha256', secret).update(value).digest('hex')
    : createHash('sha256').update(value).digest('hex')
}

const keyFor = (scope: string, identifier: string) =>
  `${scope}:${hashIdentifier(identifier)}`

const allowAll = (rule: RateLimitRule): RateLimitResult => ({
  allowed: true,
  count: 0,
  remaining: rule.limit,
  retryAfterSeconds: 0,
})

/**
 * Counts one attempt for `identifier` in `scope` and tells whether it is
 * within the limit. A window starts with the first attempt and is not
 * extended by later ones.
 */
export async function consumeRateLimit(
  scope: string,
  identifier: string,
  rule: RateLimitRule
): Promise<RateLimitResult> {
  if (isDisabled()) return allowAll(rule)

  const key = keyFor(scope, identifier)

  try {
    const [row] = await prisma.$queryRaw<
      { count: number; retryAfterSeconds: number }[]
    >`
      INSERT INTO "RateLimit" AS r ("key", "count", "windowStart", "expiresAt")
      VALUES (
        ${key},
        1,
        (now() AT TIME ZONE 'utc'),
        (now() AT TIME ZONE 'utc') + make_interval(secs => ${rule.windowSeconds}::double precision)
      )
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN r."expiresAt" <= (now() AT TIME ZONE 'utc')
          THEN 1 ELSE r."count" + 1 END,
        "windowStart" = CASE WHEN r."expiresAt" <= (now() AT TIME ZONE 'utc')
          THEN EXCLUDED."windowStart" ELSE r."windowStart" END,
        "expiresAt" = CASE WHEN r."expiresAt" <= (now() AT TIME ZONE 'utc')
          THEN EXCLUDED."expiresAt" ELSE r."expiresAt" END
      RETURNING
        r."count" AS "count",
        GREATEST(0, CEIL(EXTRACT(EPOCH FROM (r."expiresAt" - (now() AT TIME ZONE 'utc')))))::int AS "retryAfterSeconds"
    `

    const count = Number(row?.count ?? 0)
    return {
      allowed: count <= rule.limit,
      count,
      remaining: Math.max(0, rule.limit - count),
      retryAfterSeconds: Number(row?.retryAfterSeconds ?? rule.windowSeconds),
    }
  } catch (error) {
    console.error(
      `[rate-limit] ${scope}: check failed, allowing request`,
      error
    )
    return allowAll(rule)
  }
}

/** Clears the counter (e.g. after a successful login). */
export async function resetRateLimit(
  scope: string,
  identifier: string
): Promise<void> {
  if (isDisabled()) return
  try {
    await prisma.rateLimit.deleteMany({
      where: { key: keyFor(scope, identifier) },
    })
  } catch (error) {
    console.error(`[rate-limit] ${scope}: reset failed`, error)
  }
}

/** Deletes expired counters. Called by the daily cron. */
export async function purgeExpiredRateLimits(): Promise<number> {
  try {
    return await prisma.$executeRaw`
      DELETE FROM "RateLimit" WHERE "expiresAt" < (now() AT TIME ZONE 'utc')
    `
  } catch (error) {
    console.error('[rate-limit] purge failed', error)
    return 0
  }
}
