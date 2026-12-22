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
 * Database failures are handled per rule (`onDatabaseError`):
 * - 'memory' (default): degrade to a per-instance in-memory fixed window.
 *   Weaker than the shared counter, but a brute force during a database
 *   blip is still slowed down, and legitimate users are not locked out.
 * - 'open': allow the request (previous behaviour).
 * - 'closed': deny the request.
 * Errors are always logged.
 *
 * All timestamps are computed by the database in UTC, so app-server clocks
 * and the session time zone never matter.
 */

export type RateLimitFailureMode = 'memory' | 'open' | 'closed'

export interface RateLimitRule {
  /** Attempts allowed per window. */
  limit: number
  windowSeconds: number
  /** What to do when the database check fails (default 'memory'). */
  onDatabaseError?: RateLimitFailureMode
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
  loginPerIp: {
    limit: 20,
    windowSeconds: 15 * 60,
    onDatabaseError: 'memory',
  },
  /**
   * Login attempts on one email from one IP: the brute-force limit.
   * Cleared after a successful login.
   */
  loginPerEmailAndIp: {
    limit: 5,
    windowSeconds: 15 * 60,
    onDatabaseError: 'memory',
  },
  /**
   * Login attempts on one email from any IP (distributed guessing). Loose
   * on purpose: a tight per-email limit let anyone lock a user out just by
   * typing wrong passwords for their email. Cleared after a successful login.
   */
  loginPerEmail: {
    limit: 50,
    windowSeconds: 15 * 60,
    onDatabaseError: 'memory',
  },
  /** Sign-up attempts from one IP. */
  registerPerIp: {
    limit: 10,
    windowSeconds: 60 * 60,
    onDatabaseError: 'memory',
  },
  /** Password reset requests from one IP. */
  forgotPasswordPerIp: {
    limit: 10,
    windowSeconds: 60 * 60,
    onDatabaseError: 'memory',
  },
  /**
   * Reset emails sent to one address (any IP). Over the limit the request
   * still answers success but sends nothing, so it never reveals whether
   * the address has an account, and nobody can flood someone's inbox.
   */
  forgotPasswordPerEmail: {
    limit: 3,
    windowSeconds: 60 * 60,
    onDatabaseError: 'memory',
  },
  /**
   * New-password submissions from one IP. Reset tokens are long random
   * values, so this mainly stops a script from hammering the endpoint.
   */
  resetPasswordPerIp: {
    limit: 10,
    windowSeconds: 60 * 60,
    onDatabaseError: 'memory',
  },
  /** Reset-link checks from one IP (the reset page runs one per visit). */
  verifyResetTokenPerIp: {
    limit: 30,
    windowSeconds: 60 * 60,
    onDatabaseError: 'memory',
  },
  /** Push subscribe/unsubscribe calls of one user. */
  pushSubscribePerUser: {
    limit: 30,
    windowSeconds: 60 * 60,
    onDatabaseError: 'memory',
  },
  /** Test notifications one user may send to their own devices. */
  pushTestPerUser: {
    limit: 5,
    windowSeconds: 60 * 60,
    onDatabaseError: 'memory',
  },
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

const denyAll = (rule: RateLimitRule): RateLimitResult => ({
  allowed: false,
  count: rule.limit + 1,
  remaining: 0,
  retryAfterSeconds: Math.min(rule.windowSeconds, 60),
})

// ============================================================================
// IN-MEMORY FALLBACK (only used while the database check is failing)
// ============================================================================

/** Bound on tracked keys so the fallback can never exhaust memory. */
const MEMORY_MAX_KEYS = 10_000

const memoryWindows = new Map<string, { count: number; expiresAt: number }>()

/** Drops expired windows; if still full, drops the oldest ones. */
function pruneMemoryWindows(now: number) {
  memoryWindows.forEach((entry, key) => {
    if (entry.expiresAt <= now) memoryWindows.delete(key)
  })
  while (memoryWindows.size >= MEMORY_MAX_KEYS) {
    const oldest = memoryWindows.keys().next().value
    if (oldest === undefined) break
    memoryWindows.delete(oldest)
  }
}

/** Same fixed-window semantics as the SQL upsert, for one instance. */
function consumeInMemory(
  key: string,
  rule: RateLimitRule,
  now = Date.now()
): RateLimitResult {
  let entry = memoryWindows.get(key)

  if (!entry || entry.expiresAt <= now) {
    if (!entry && memoryWindows.size >= MEMORY_MAX_KEYS) {
      pruneMemoryWindows(now)
    }
    entry = { count: 0, expiresAt: now + rule.windowSeconds * 1000 }
    memoryWindows.set(key, entry)
  }

  entry.count += 1

  return {
    allowed: entry.count <= rule.limit,
    count: entry.count,
    remaining: Math.max(0, rule.limit - entry.count),
    retryAfterSeconds: Math.max(0, Math.ceil((entry.expiresAt - now) / 1000)),
  }
}

const onDatabaseFailure = (
  key: string,
  rule: RateLimitRule
): RateLimitResult => {
  switch (rule.onDatabaseError ?? 'memory') {
    case 'open':
      return allowAll(rule)
    case 'closed':
      return denyAll(rule)
    default:
      return consumeInMemory(key, rule)
  }
}

// ============================================================================
// PUBLIC API
// ============================================================================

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
      `[rate-limit] ${scope}: database check failed, using '${rule.onDatabaseError ?? 'memory'}' fallback`,
      error
    )
    return onDatabaseFailure(key, rule)
  }
}

/** Clears the counter (e.g. after a successful login). */
export async function resetRateLimit(
  scope: string,
  identifier: string
): Promise<void> {
  if (isDisabled()) return
  const key = keyFor(scope, identifier)
  memoryWindows.delete(key)
  try {
    await prisma.rateLimit.deleteMany({ where: { key } })
  } catch (error) {
    console.error(`[rate-limit] ${scope}: reset failed`, error)
  }
}

/** Deletes expired counters. Called by the daily cron. */
export async function purgeExpiredRateLimits(): Promise<number> {
  pruneMemoryWindows(Date.now())
  try {
    return await prisma.$executeRaw`
      DELETE FROM "RateLimit" WHERE "expiresAt" < (now() AT TIME ZONE 'utc')
    `
  } catch (error) {
    console.error('[rate-limit] purge failed', error)
    return 0
  }
}
