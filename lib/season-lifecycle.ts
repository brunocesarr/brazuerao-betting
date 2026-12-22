import { type AlertLevel, sendOpsAlert } from '@/lib/alerts'
import { findUnknownBetTeams, UnknownBetTeamsError } from '@/lib/bet-team-guard'
import { fetchGloboStandings } from '@/lib/globo-esporte'
import { prisma } from '@/lib/prisma'
import { getActiveSeason, getSeasonByYear } from '@/lib/season'
import { getLiveStandings, isPreviousSeasonTable } from '@/lib/standings'
import { isSeasonYearStarted, zonedDateTimeToUtc } from '@/lib/timezone'
import { computeLeaderboard } from '@/repositories/brazuerao.repository'
import {
  buildRulesSnapshots,
  mirrorLegacyDeadlines,
  repairLegacyDeadlineDrift,
  specialColumnsOf,
  specialSettingsOf,
} from '@/repositories/group-season.repository'
import { type TeamPositionAPIResponse } from '@/types/api'
import { summarizeUnknownTeams } from '@/utils/bet-teams.utils'
import { Prisma, type Season } from '@prisma/client'

/**
 * Season lifecycle: LOCKED -> (close) FINISHED -> (rollover) next year
 * UPCOMING -> (Jan 1 of that year, Brasília) OPEN.
 * Bets for a season only open once its calendar year has started.
 * Every step is idempotent so the cron can safely run daily and a manual
 * override can be repeated. Concurrent runs are serialized with a row lock
 * on the Season being changed.
 */

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

// ============================================================================
// CALENDAR (configurable: the Brasileirão calendar changes between years)
// ============================================================================

/** Feb 29 is rejected: it does not exist every year. */
const isValidMonthDay = (month: number, day: number) =>
  month >= 1 &&
  month <= 12 &&
  day >= 1 &&
  !(month === 2 && day === 29) &&
  new Date(Date.UTC(2024, month - 1, day)).getUTCMonth() === month - 1

/** "MM-DD" -> { month, day }, or null when malformed. */
const parseMonthDay = (value: string) => {
  const match = /^(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const month = Number(match[1])
  const day = Number(match[2])
  return isValidMonthDay(month, day) ? { month, day } : null
}

/** "MM-DDTHH:mm" -> { month, day, hour, minute }, or null when malformed. */
const parseMonthDayTime = (value: string) => {
  const match = /^(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const [month, day, hour, minute] = match.slice(1).map(Number)
  if (!isValidMonthDay(month, day) || hour > 23 || minute > 59) return null
  return { month, day, hour, minute }
}

const DEFAULT_AUTO_CLOSE = { month: 11, day: 1 }
const DEFAULT_BETS_CLOSE = { month: 1, day: 28, hour: 17, minute: 59 }

/** Reads a calendar env var, warning (not failing) on a bad value. */
function readCalendarEnv<T>(
  name: string,
  parse: (value: string) => T | null,
  fallback: T,
  expected: string
): T {
  const raw = process.env[name]
  if (!raw) return fallback
  const parsed = parse(raw)
  if (parsed) return parsed
  console.warn(
    `[season] invalid ${name}="${raw}" (expected ${expected}); using the default`
  )
  return fallback
}

/**
 * Default bets deadline for a new season, Brasília time.
 * SEASON_DEFAULT_BETS_CLOSE_AT="MM-DDTHH:mm" (default 01-28T17:59, :59 s).
 */
export const defaultBetsCloseAt = (year: number) => {
  const { month, day, hour, minute } = readCalendarEnv(
    'SEASON_DEFAULT_BETS_CLOSE_AT',
    parseMonthDayTime,
    DEFAULT_BETS_CLOSE,
    'MM-DDTHH:mm'
  )
  return zonedDateTimeToUtc({ year, month, day, hour, minute, second: 59 })
}

/** Midnight of Jan 1 in Brasília time. */
const startOfYear = (year: number) =>
  zonedDateTimeToUtc({ year, month: 1, day: 1 })

/**
 * Earliest moment the cron may close a season on its own: a finished-looking
 * table before it can only be a stale one.
 * SEASON_AUTO_CLOSE_NOT_BEFORE="MM-DD" (default 11-01), Brasília time.
 */
export const autoCloseNotBefore = (year: number) => {
  const { month, day } = readCalendarEnv(
    'SEASON_AUTO_CLOSE_NOT_BEFORE',
    parseMonthDay,
    DEFAULT_AUTO_CLOSE,
    'MM-DD'
  )
  return zonedDateTimeToUtc({ year, month, day })
}

// ============================================================================
// LIMITS & TIME BUDGET
// ============================================================================

/** Generous limits: closing and rollover write rows for every group. */
const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 }

/** Shortest transaction timeout ever used, even when the budget is low. */
const MIN_TX_TIMEOUT_MS = 5_000

/** Close retries when bets/memberships change while scoring. */
const CLOSE_MAX_ATTEMPTS = 3

/** Time needed to start a close / a retry / a rollover from the cron. */
const CLOSE_MIN_BUDGET_MS = 60_000
const CLOSE_RETRY_MIN_BUDGET_MS = 30_000
const ROLLOVER_MIN_BUDGET_MS = 20_000

/** Groups scored at once: bounded so a big close never floods the pool. */
const CONCURRENCY = 5

/** Unknown names listed in a cron alert (the full list is in the logs). */
const MAX_ALERT_UNKNOWN_NAMES = 10

/** Milliseconds left before `deadlineAt` (epoch ms); Infinity when unset. */
const remainingMs = (deadlineAt?: number) =>
  deadlineAt === undefined ? Number.POSITIVE_INFINITY : deadlineAt - Date.now()

/** Transaction options that never outlive the caller's time budget. */
const txOptionsWithin = (deadlineAt?: number) => ({
  ...TX_OPTIONS,
  timeout: Math.max(
    MIN_TX_TIMEOUT_MS,
    Math.min(TX_OPTIONS.timeout, remainingMs(deadlineAt) - 2_000)
  ),
})

/** `Promise.all(items.map(fn))` with at most `limit` calls in flight. */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = []
  for (let i = 0; i < items.length; i += limit) {
    results.push(...(await Promise.all(items.slice(i, i + limit).map(fn))))
  }
  return results
}

// ============================================================================
// TABLE COMPLETENESS
// ============================================================================

/**
 * A round-robin table is final when every team has played 2 * (n - 1).
 *
 * `maxMissingMatches` tolerates matches that were never played (e.g. a
 * cancelled game): each team may be short by at most that many matches and
 * at most `2 * maxMissingMatches` teams may be short at all.
 */
export function isTableComplete(
  table: TeamPositionAPIResponse[],
  maxMissingMatches = 0
): boolean {
  if (table.length < 2) return false
  const rounds = 2 * (table.length - 1)
  let teamsShort = 0

  for (const team of table) {
    if (team.played > rounds) return false
    const missing = rounds - team.played
    if (missing > maxMissingMatches) return false
    if (missing > 0) teamsShort++
  }

  return teamsShort <= 2 * maxMissingMatches
}

/**
 * Matches tolerated as missing when auto-closing. Strict during the season
 * year; from Jan 1 of the next year one unplayed match is accepted, so a
 * cancelled game does not leave the season LOCKED forever.
 * Override with SEASON_MAX_MISSING_MATCHES.
 */
export function missingMatchesTolerance(year: number, now: Date): number {
  const fromEnv = Number.parseInt(process.env.SEASON_MAX_MISSING_MATCHES ?? '')
  if (Number.isInteger(fromEnv) && fromEnv >= 0) return fromEnv
  return now >= startOfYear(year + 1) ? 1 : 0
}

/** Serializes lifecycle changes on one season row (released on commit). */
const lockSeasonRow = (tx: Prisma.TransactionClient, year: number) =>
  tx.$queryRaw`SELECT "year" FROM "Season" WHERE "year" = ${year} FOR UPDATE`

// ============================================================================
// LOCK
// ============================================================================

/** Moves OPEN seasons whose bets deadline has passed to LOCKED. */
export async function lockExpiredSeasons(now = new Date()): Promise<number[]> {
  const expired = await prisma.season.findMany({
    where: { status: 'OPEN', betsCloseAt: { lte: now } },
    select: { year: true },
  })
  if (expired.length === 0) return []

  await prisma.season.updateMany({
    where: { year: { in: expired.map((s) => s.year) }, status: 'OPEN' },
    data: { status: 'LOCKED' },
  })
  return expired.map((s) => s.year)
}

// ============================================================================
// CLOSE
// ============================================================================

export interface CloseSeasonOptions {
  /**
   * Table to freeze. Defaults to the stored final table when re-closing,
   * otherwise the live table.
   */
  standings?: TeamPositionAPIResponse[]
  /**
   * Skip the status and "table is complete" checks, and allow re-closing.
   * Also re-scores groups whose admins finalized the season by hand.
   */
  force?: boolean
  /**
   * Freeze even if some ranked bets have team names outside the table
   * (they score zero for those teams). Defaults to `force`, so manual admin
   * closes keep working; the automatic close always refuses.
   */
  allowUnknownTeams?: boolean
  /** Unplayed matches tolerated by the completeness check (default 0). */
  maxMissingMatches?: number
  /**
   * Epoch ms by which the close must be done (serverless time limit). The
   * transaction timeout is bounded by it and no retry starts without
   * enough time left. Unset: no limit (manual/admin runs).
   */
  deadlineAt?: number
}

export type CloseSeasonResult =
  | { closed: true; year: number; groups: number; results: number }
  | { closed: false; year: number; reason: 'already-closed' }

class AlreadyClosedError extends Error {}
class StaleScoringError extends Error {}

type Tx = Prisma.TransactionClient | typeof prisma

/**
 * Cheap fingerprint of everything a ranking depends on. If it changes
 * between scoring and writing, the close is retried with fresh data.
 */
async function scoringFingerprint(year: number, client: Tx = prisma) {
  const [bets, memberships, groupSeasons, specialPicks] = await Promise.all([
    client.bet.aggregate({
      where: { season: year, groupId: { not: null } },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    client.userBetGroup.aggregate({
      where: { group: { groupSeasons: { some: { year } } } },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    client.groupSeason.aggregate({
      where: { year },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    // Extra picks (and bonus denials, which touch updatedAt) change scores.
    client.betSpecialPick.aggregate({
      where: { season: year },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
  ])

  return JSON.stringify([
    bets._count._all,
    bets._max.updatedAt?.toISOString() ?? null,
    memberships._count._all,
    memberships._max.updatedAt?.toISOString() ?? null,
    groupSeasons._count._all,
    groupSeasons._max.updatedAt?.toISOString() ?? null,
    specialPicks._count._all,
    specialPicks._max.updatedAt?.toISOString() ?? null,
  ])
}

/**
 * Scores every group of a season against `table` (read-only). Groups whose
 * admins already finalized the season by hand keep their frozen ranking,
 * unless `includeManuallyClosed` (forced re-close).
 */
async function scoreSeason(
  year: number,
  table: TeamPositionAPIResponse[],
  { includeManuallyClosed = false }: { includeManuallyClosed?: boolean } = {}
) {
  const groupSeasons = await prisma.groupSeason.findMany({
    where: includeManuallyClosed ? { year } : { year, closedById: null },
    select: { id: true, groupId: true },
  })
  const rankings = await mapLimit(
    groupSeasons,
    CONCURRENCY,
    async (groupSeason) => ({
      groupSeasonId: groupSeason.id,
      rows: await computeLeaderboard(groupSeason.groupId, year, table, {
        includeSpecial: true,
      }),
    })
  )

  const results = rankings.flatMap(({ groupSeasonId, rows }) =>
    rows.map((row, index) => ({
      groupSeasonId,
      userId: row.userId,
      username: row.username,
      position: row.position,
      sortOrder: index,
      totalScore: row.totalScore,
      score: row.score,
      predictions: row.predictions,
    }))
  )

  return { ids: groupSeasons.map((groupSeason) => groupSeason.id), results }
}

const isRetryable = (error: unknown) =>
  error instanceof StaleScoringError ||
  (error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2034') // serialization failure / write conflict

/**
 * Freezes a season: stores the final table, writes every group's ranking to
 * GroupSeasonResult and marks the season FINISHED. All-or-nothing.
 * Refuses (UnknownBetTeamsError) while ranked bets have team names outside
 * the table, unless `allowUnknownTeams`.
 */
export async function closeSeason(
  year: number,
  {
    standings,
    force = false,
    allowUnknownTeams,
    maxMissingMatches = 0,
    deadlineAt,
  }: CloseSeasonOptions = {}
): Promise<CloseSeasonResult> {
  const season = await prisma.season.findUnique({ where: { year } })
  if (!season) throw new Error(`Season ${year} not found`)

  if (season.status === 'FINISHED' && !force) {
    return { closed: false, year, reason: 'already-closed' }
  }
  if (season.status !== 'LOCKED' && !force) {
    throw new Error(
      `Season ${year} is ${season.status}; only LOCKED seasons can be closed`
    )
  }

  const stored = season.finalStandings as TeamPositionAPIResponse[] | null
  const table =
    standings ??
    (Array.isArray(stored)
      ? stored
      : await fetchGloboStandings({ fresh: true }))

  if (!force) {
    if (!isTableComplete(table, maxMissingMatches)) {
      throw new Error(
        `Season ${year} table is not final yet (not every team has played all rounds)`
      )
    }
    if (await isPreviousSeasonTable(table, year)) {
      throw new Error(
        `The table is still the ${year - 1} final table, not ${year}`
      )
    }
  }

  const unknownTeamsAllowed = allowUnknownTeams ?? force

  for (let attempt = 1; ; attempt++) {
    if (attempt > 1 && remainingMs(deadlineAt) < CLOSE_RETRY_MIN_BUDGET_MS) {
      throw new Error(
        `Season ${year}: data kept changing and there is no time left to retry; the next run will close it`
      )
    }

    // Score first (outside the transaction, it is heavy), then verify inside
    // the transaction that nothing it depends on changed meanwhile.
    const fingerprint = await scoringFingerprint(year)

    // Team-name guard. Runs after the fingerprint: if a bet changes after
    // this check, the fingerprint differs and the retry checks again.
    const unknownTeams = await findUnknownBetTeams(year, table, {
      includeManuallyClosed: force,
    })
    if (unknownTeams.length > 0) {
      if (!unknownTeamsAllowed) {
        throw new UnknownBetTeamsError(year, unknownTeams)
      }
      console.warn(
        `[season] close ${year}: freezing with ${unknownTeams.length} bet(s) ` +
          `using unknown teams (${summarizeUnknownTeams(unknownTeams).join(', ')})`
      )
    }

    const { ids, results } = await scoreSeason(year, table, {
      includeManuallyClosed: force,
    })

    try {
      const closedAt = new Date()
      await prisma.$transaction(
        async (tx) => {
          await lockSeasonRow(tx, year)

          const current = await tx.season.findUniqueOrThrow({
            where: { year },
          })
          if (current.status === 'FINISHED' && !force) {
            throw new AlreadyClosedError()
          }
          if ((await scoringFingerprint(year, tx)) !== fingerprint) {
            throw new StaleScoringError()
          }

          await tx.season.update({
            where: { year },
            data: {
              status: 'FINISHED',
              finalStandings: table as unknown as Prisma.InputJsonValue,
              closedAt,
            },
          })
          await tx.groupSeasonResult.deleteMany({
            where: { groupSeasonId: { in: ids } },
          })
          await tx.groupSeasonResult.createMany({ data: results })
          await tx.groupSeason.updateMany({
            where: { id: { in: ids } },
            // A forced re-close also re-scores hand-finalized groups with
            // the season table, so their manual marks are cleared.
            data: force
              ? { closedAt, closedById: null, finalStandings: Prisma.DbNull }
              : { closedAt },
          })
        },
        {
          ...txOptionsWithin(deadlineAt),
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        }
      )

      return { closed: true, year, groups: ids.length, results: results.length }
    } catch (error) {
      if (error instanceof AlreadyClosedError) {
        return { closed: false, year, reason: 'already-closed' }
      }
      if (isRetryable(error) && attempt < CLOSE_MAX_ATTEMPTS) {
        console.warn(
          `[season] close ${year}: data changed while scoring, retrying (${attempt})`
        )
        continue
      }
      throw error
    }
  }
}

// ============================================================================
// ROLLOVER
// ============================================================================

export interface RolloverOptions {
  /** Bets deadline for the new season; defaults to defaultBetsCloseAt. */
  betsCloseAt?: Date
  /** Allow rolling over a season that has not been closed yet. */
  force?: boolean
  /**
   * Reference instant. Before Jan 1 (Brasília) of the new season's year the
   * season is created/kept UPCOMING: bets only open once its year starts.
   */
  now?: Date
}

export interface RolloverResult {
  year: number
  seasonCreated: boolean
  groupsCarriedOver: number
  /** OPEN once the new season's year has started, otherwise UPCOMING. */
  status: Season['status']
}

/**
 * Prepares the season after `fromYear` and carries every group that took
 * part over to it (members are not per season, so they carry automatically).
 * The new season is only OPEN from Jan 1 of its own year; before that it
 * stays UPCOMING and a later run (cron or openSeasonIfDue) opens it.
 * Re-running only fills in groups that are still missing. Reads and writes
 * happen in one transaction, so rule snapshots can never be stale.
 */
export async function rolloverSeason(
  fromYear: number,
  { betsCloseAt, force = false, now = new Date() }: RolloverOptions = {}
): Promise<RolloverResult> {
  const year = fromYear + 1
  const opensNow = isSeasonYearStarted(year, now)

  return prisma.$transaction(async (tx) => {
    await lockSeasonRow(tx, fromYear)

    const from = await tx.season.findUnique({ where: { year: fromYear } })
    if (!from) throw new Error(`Season ${fromYear} not found`)
    if (from.status !== 'FINISHED' && !force) {
      throw new Error(`Season ${fromYear} must be closed before rolling over`)
    }

    const [participants, alreadyCarried] = await Promise.all([
      tx.groupSeason.findMany({
        where: { year: fromYear },
        select: {
          groupId: true,
          bonusRuleEnabled: true,
          kamikazeRuleEnabled: true,
          bonusPoints: true,
          kamikazeMultiplier: true,
          kamikazePenalty: true,
        },
      }),
      tx.groupSeason.findMany({ where: { year }, select: { groupId: true } }),
    ])
    const carriedIds = new Set(alreadyCarried.map((row) => row.groupId))
    const previousSettings = new Map(
      participants.map((row) => [row.groupId, row])
    )
    const missing = participants
      .map((row) => row.groupId)
      .filter((groupId) => !carriedIds.has(groupId))

    // One batched query on the transaction connection (instead of one per
    // group), so a season with many groups stays well within the timeout.
    const snapshotsByGroup = await buildRulesSnapshots(missing, tx)

    const existing = await tx.season.findUnique({ where: { year } })
    const seasonCreated = !existing

    let season: Season
    if (!existing) {
      season = await tx.season.create({
        data: {
          year,
          // Bets for a season only open once its calendar year starts.
          status: opensNow ? ('OPEN' as const) : ('UPCOMING' as const),
          betsCloseAt: betsCloseAt ?? defaultBetsCloseAt(year),
        },
      })
    } else if (existing.status === 'UPCOMING' && opensNow) {
      // Pre-created / early-rolled seasons start UPCOMING; from Jan 1 the
      // rollover is what opens them.
      season = await tx.season.update({
        where: { year },
        data: {
          status: 'OPEN' as const,
          ...(betsCloseAt ? { betsCloseAt } : {}),
        },
      })
    } else if (existing.status === 'UPCOMING' && betsCloseAt) {
      // Still before Jan 1: only adjust the deadline, keep it closed.
      season = await tx.season.update({
        where: { year },
        data: { betsCloseAt },
      })
    } else {
      season = existing
    }

    // Groups are carried over even while UPCOMING, so on Jan 1 opening the
    // season is just a status change (createMany skips duplicates).
    const { count } = await tx.groupSeason.createMany({
      data: missing.map((groupId) => ({
        groupId,
        year,
        deadlineAt: season.betsCloseAt,
        rulesSnapshot: snapshotsByGroup.get(groupId) ?? [],
        // Pre-filled from last season; each group may change them until
        // the new season's deadline.
        ...specialColumnsOf(specialSettingsOf(previousSettings.get(groupId))),
      })),
      skipDuplicates: true,
    })
    // Same transaction, single helper: the legacy column mirrors the new
    // active season's deadline.
    await mirrorLegacyDeadlines(missing, season.betsCloseAt, tx)

    return {
      year,
      seasonCreated,
      groupsCarriedOver: count,
      status: season.status,
    }
  }, TX_OPTIONS)
}

/**
 * Opens the active UPCOMING season as soon as its calendar year starts
 * (idempotent). Called from the bets and active-season routes so bets open
 * at 00:00 BRT on Jan 1 instead of waiting for the daily cron.
 * Pass `active` when the caller already loaded it to save queries.
 * Returns true when the season is OPEN after the call.
 */
export async function openSeasonIfDue(
  now: Date = new Date(),
  active?: Season | null
): Promise<boolean> {
  const season = active === undefined ? await getActiveSeason() : active
  if (!season || season.status !== 'UPCOMING') return false
  if (!isSeasonYearStarted(season.year, now)) return false

  const previous = await getSeasonByYear(season.year - 1)
  if (previous?.status !== 'FINISHED') return false

  try {
    const result = await rolloverSeason(previous.year, { now })
    return result.status === 'OPEN'
  } catch (error) {
    // Concurrent requests right after midnight are serialized by the row
    // lock; if one still fails, another request (or the cron) opens it.
    console.warn(`[season] openSeasonIfDue ${season.year}: ${messageOf(error)}`)
    return false
  }
}

// ============================================================================
// CRON
// ============================================================================

export interface CronAlert {
  level: AlertLevel
  message: string
}

export interface CronReport {
  locked: number[]
  activeYear: number | null
  action:
    | 'none'
    | 'waiting-for-season-end'
    | 'waiting-for-final-table'
    | 'waiting-for-year-start'
    | 'live-source-unavailable'
    | 'deferred-no-time-left'
    | 'blocked-unknown-teams'
    | 'closed-and-rolled-over'
    | 'closed-rolled-over-upcoming'
    | 'closed-rollover-pending'
    | 'rolled-over'
    | 'rolled-over-upcoming'
  closed?: CloseSeasonResult
  rollover?: RolloverResult
  /** Daily health check of the live table source. */
  liveSource?: { ok: true; teams: number } | { ok: false; error: string }
  /** Legacy BetGroup deadlines realigned with GroupSeason. */
  deadlinesRepaired?: number
  /** Bets blocking the close because of team names outside the table. */
  unknownTeams?: { bets: number; names: string[] }
  /** Kept for compatibility; also present in `alerts`. */
  warning?: string
  /** Everything a human should look at; also sent to ALERT_WEBHOOK_URL. */
  alerts: CronAlert[]
}

export interface SeasonCronOptions {
  /**
   * Epoch ms by which the run must end (function time limit minus a
   * margin). Heavy steps are deferred to the next run when time is short;
   * every step is idempotent, so the next run picks up where this stopped.
   */
  deadlineAt?: number
}

/** Detects scraper breakage early instead of at season close. */
async function checkLiveSource(report: CronReport, seasonRunning: boolean) {
  try {
    const table = await fetchGloboStandings({ fresh: true })
    report.liveSource = { ok: true, teams: table.length }
  } catch (error) {
    const message = messageOf(error)
    report.liveSource = { ok: false, error: message }
    report.alerts.push({
      level: seasonRunning ? 'error' : 'warning',
      message:
        `Live table source (Globo Esporte) is failing: ${message}. ` +
        'Live views fall back to stale data. If it persists, publish the ' +
        'teams via /api/admin/seasons/[year]/teams and close the season ' +
        'manually with `standings`.',
    })
  }
}

/** Keeps the legacy deadline column aligned with GroupSeason. */
async function repairDeadlines(report: CronReport, year: number) {
  try {
    const repaired = await repairLegacyDeadlineDrift(year)
    if (repaired > 0) {
      report.deadlinesRepaired = repaired
      report.alerts.push({
        level: 'warning',
        message:
          `${repaired} group(s) had BetGroup.deadlineAt out of sync with ` +
          `GroupSeason ${year}; the legacy column was realigned. Some code ` +
          'path is still writing deadlines outside setGroupSeasonDeadline.',
      })
    }
  } catch (error) {
    report.alerts.push({
      level: 'warning',
      message: `Deadline drift check failed: ${messageOf(error)}`,
    })
  }
}

/**
 * Older seasons still LOCKED. The cron only handles the active season, and
 * an OPEN season wins over a LOCKED one, so after a forced rollover the
 * previous season would stay LOCKED forever, silently (its rankings then
 * fail without a table). It is never closed automatically here: the live
 * source already shows the new season. An admin closes it with the final
 * standings; until then this alerts every day.
 */
async function alertOnStrandedSeasons(report: CronReport, activeYear: number) {
  try {
    const stranded = await prisma.season.findMany({
      where: { status: 'LOCKED', year: { lt: activeYear } },
      select: { year: true },
      orderBy: { year: 'asc' },
    })
    for (const { year } of stranded) {
      report.alerts.push({
        level: 'error',
        message:
          `Season ${year} is still LOCKED while ${activeYear} is active, so ` +
          `the cron will never close it. Close it manually with the final ` +
          `standings: POST /api/admin/seasons/${year}/close.`,
      })
    }
  } catch (error) {
    report.alerts.push({
      level: 'warning',
      message: `Stranded season check failed: ${messageOf(error)}`,
    })
  }
}

async function runCronSteps(
  report: CronReport,
  now: Date,
  deadlineAt?: number
) {
  report.locked = await lockExpiredSeasons(now)
  const active = await getActiveSeason()
  report.activeYear = active?.year ?? null

  if (!active) return

  await alertOnStrandedSeasons(report, active.year)

  // A season closed earlier whose rollover did not complete: finish it.
  // Before Jan 1 the next season is created UPCOMING (not open for bets).
  if (active.status === 'FINISHED') {
    report.rollover = await rolloverSeason(active.year, { now })
    report.action =
      report.rollover.status === 'OPEN' ? 'rolled-over' : 'rolled-over-upcoming'
    return
  }

  // An UPCOMING season becomes "active" (newest of any status) once the
  // previous one is FINISHED and nothing is OPEN/LOCKED. Rolling over is
  // idempotent: it carries missing groups and only opens the season once
  // its calendar year has started (Jan 1, Brasília).
  if (active.status === 'UPCOMING') {
    const previous = await getSeasonByYear(active.year - 1)
    if (previous?.status === 'FINISHED') {
      report.rollover = await rolloverSeason(previous.year, { now })
      report.action =
        report.rollover.status === 'OPEN'
          ? 'rolled-over'
          : 'waiting-for-year-start'
    } else if (!isSeasonYearStarted(active.year, now)) {
      report.action = 'waiting-for-year-start'
    }
    return
  }

  // OPEN or LOCKED from here on.
  await repairDeadlines(report, active.year)
  await checkLiveSource(report, active.status === 'LOCKED')

  if (active.status !== 'LOCKED') return

  if (now < autoCloseNotBefore(active.year)) {
    report.action = 'waiting-for-season-end'
    return
  }

  const maxMissingMatches = missingMatchesTolerance(active.year, now)

  // Empty while the source still shows the previous season's table.
  let table: TeamPositionAPIResponse[]
  try {
    table = await getLiveStandings(active.year, { fresh: true })
  } catch (error) {
    report.action = 'live-source-unavailable'
    report.alerts.push({
      level: 'error',
      message:
        `Could not read the live table to close ${active.year}: ` +
        `${messageOf(error)}. Close it manually with the final standings.`,
    })
    return
  }

  if (!isTableComplete(table, maxMissingMatches)) {
    report.action = 'waiting-for-final-table'
    if (now >= startOfYear(active.year + 1)) {
      report.warning =
        `Season ${active.year} is still LOCKED after the year ended and the ` +
        `live table is not final. Close it manually with the final standings.`
      report.alerts.push({ level: 'error', message: report.warning })
    }
    return
  }

  if (remainingMs(deadlineAt) < CLOSE_MIN_BUDGET_MS) {
    report.action = 'deferred-no-time-left'
    report.alerts.push({
      level: 'warning',
      message: `Season ${active.year} is ready to close but this run is out of time; the next run will close it.`,
    })
    return
  }

  try {
    // The automatic close never freezes results with unknown team names.
    report.closed = await closeSeason(active.year, {
      standings: table,
      maxMissingMatches,
      deadlineAt,
      allowUnknownTeams: false,
    })
  } catch (error) {
    if (!(error instanceof UnknownBetTeamsError)) throw error

    console.warn('[season] close blocked by unknown team names', error.problems)
    report.action = 'blocked-unknown-teams'
    report.unknownTeams = {
      bets: error.problems.length,
      names: error.unknownNames,
    }
    const listed = error.unknownNames.slice(0, MAX_ALERT_UNKNOWN_NAMES)
    report.alerts.push({
      level: 'error',
      message:
        `Season ${active.year} is ready to close, but ${error.problems.length} ` +
        `bet(s) use team names outside the final table: ${listed.join(', ')}` +
        `${error.unknownNames.length > listed.length ? ', …' : ''}. ` +
        'Add the aliases to RAW_TEAM_ALIASES and deploy; the next run will ' +
        'close it. To freeze anyway, close manually with allowUnknownTeams.',
    })
    return
  }

  // The FINISHED branch above completes it on the next run.
  if (remainingMs(deadlineAt) < ROLLOVER_MIN_BUDGET_MS) {
    report.action = 'closed-rollover-pending'
    report.alerts.push({
      level: 'warning',
      message: `Season ${active.year} closed; rollover deferred to the next run (out of time).`,
    })
    return
  }

  // Closing in Nov/Dec creates next year's season UPCOMING; it opens on Jan 1.
  report.rollover = await rolloverSeason(active.year, { now })
  report.action =
    report.rollover.status === 'OPEN'
      ? 'closed-and-rolled-over'
      : 'closed-rolled-over-upcoming'
}

/**
 * Daily job. Locks seasons whose deadline passed, checks the live source
 * and deadline consistency, then, once the league table is final, closes
 * the LOCKED season and prepares the next one (opened from Jan 1 of its
 * year). Alerts are always delivered, also when a step throws.
 */
export async function runSeasonCron(
  now = new Date(),
  { deadlineAt }: SeasonCronOptions = {}
): Promise<CronReport> {
  const report: CronReport = {
    locked: [],
    activeYear: null,
    action: 'none',
    alerts: [],
  }

  try {
    await runCronSteps(report, now, deadlineAt)
  } catch (error) {
    report.alerts.push({
      level: 'error',
      message: `Season cron failed (last action: ${report.action}): ${messageOf(error)}`,
    })
    throw error
  } finally {
    await Promise.all(
      report.alerts.map((alert) =>
        sendOpsAlert({ ...alert, source: 'season-cron' })
      )
    )
  }

  return report
}
