import { fetchGloboStandings } from '@/lib/globo-esporte'
import { prisma } from '@/lib/prisma'
import { getActiveSeason, getSeasonByYear } from '@/lib/season'
import { getLiveStandings, isPreviousSeasonTable } from '@/lib/standings'
import { zonedDateTimeToUtc } from '@/lib/timezone'
import { computeLeaderboard } from '@/repositories/brazuerao.repository'
import { buildRulesSnapshots } from '@/repositories/group-season.repository'
import { TeamPositionAPIResponse } from '@/types/api'
import { Prisma } from '@prisma/client'

/**
 * Season lifecycle: LOCKED -> (close) FINISHED -> (rollover) next year OPEN.
 * Every step is idempotent so the cron can safely run daily and a manual
 * override can be repeated. Concurrent runs are serialized with a row lock
 * on the Season being changed.
 */

type Tx = Prisma.TransactionClient | typeof prisma

/** Default bets deadline for a new season: Jan 28, 17:59:59 Brasília time. */
const defaultBetsCloseAt = (year: number) =>
  zonedDateTimeToUtc({
    year,
    month: 1,
    day: 28,
    hour: 17,
    minute: 59,
    second: 59,
  })

/** Midnight of Jan 1 in Brasília time. */
const startOfYear = (year: number) =>
  zonedDateTimeToUtc({ year, month: 1, day: 1 })

/** Generous limits: closing and rollover write rows for every group. */
const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 }

/** Close retries when bets/memberships change while scoring. */
const CLOSE_MAX_ATTEMPTS = 3

/**
 * Earliest moment the cron may close a season on its own. The Brasileirão
 * ends around December 10; a finished-looking table before November can only
 * be a stale one.
 */
const autoCloseNotBefore = (year: number) =>
  zonedDateTimeToUtc({ year, month: 11, day: 1 })

/** Groups scored at once: bounded so a big close never floods the pool. */
const CONCURRENCY = 5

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
  /** Unplayed matches tolerated by the completeness check (default 0). */
  maxMissingMatches?: number
}

export type CloseSeasonResult =
  | { closed: true; year: number; groups: number; results: number }
  | { closed: false; year: number; reason: 'already-closed' }

class AlreadyClosedError extends Error {}
class StaleScoringError extends Error {}

/**
 * Cheap fingerprint of everything a ranking depends on. If it changes
 * between scoring and writing, the close is retried with fresh data.
 */
async function scoringFingerprint(year: number, client: Tx = prisma) {
  const [bets, memberships, groupSeasons] = await Promise.all([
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
  ])

  return JSON.stringify([
    bets._count._all,
    bets._max.updatedAt?.toISOString() ?? null,
    memberships._count._all,
    memberships._max.updatedAt?.toISOString() ?? null,
    groupSeasons._count._all,
    groupSeasons._max.updatedAt?.toISOString() ?? null,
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
      rows: await computeLeaderboard(groupSeason.groupId, year, table),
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
 */
export async function closeSeason(
  year: number,
  { standings, force = false, maxMissingMatches = 0 }: CloseSeasonOptions = {}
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

  for (let attempt = 1; ; attempt++) {
    // Score first (outside the transaction, it is heavy), then verify inside
    // the transaction that nothing it depends on changed meanwhile.
    const fingerprint = await scoringFingerprint(year)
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
          ...TX_OPTIONS,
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
  /** Bets deadline for the new season; defaults to Jan 28 of that year. */
  betsCloseAt?: Date
  /** Allow rolling over a season that has not been closed yet. */
  force?: boolean
}

export interface RolloverResult {
  year: number
  seasonCreated: boolean
  groupsCarriedOver: number
}

/**
 * Opens the season after `fromYear` and carries every group that took part
 * over to it (members are not per season, so they carry automatically).
 * Re-running only fills in groups that are still missing. Reads and writes
 * happen in one transaction, so rule snapshots can never be stale.
 */
export async function rolloverSeason(
  fromYear: number,
  { betsCloseAt, force = false }: RolloverOptions = {}
): Promise<RolloverResult> {
  const year = fromYear + 1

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
        select: { groupId: true },
      }),
      tx.groupSeason.findMany({ where: { year }, select: { groupId: true } }),
    ])
    const carriedIds = new Set(alreadyCarried.map((row) => row.groupId))
    const missing = participants
      .map((row) => row.groupId)
      .filter((groupId) => !carriedIds.has(groupId))

    // One batched query on the transaction connection (instead of one per
    // group), so a season with many groups stays well within the timeout.
    const snapshotsByGroup = await buildRulesSnapshots(missing, tx)

    const existing = await tx.season.findUnique({ where: { year } })
    const seasonCreated = !existing
    const season = existing
      ? existing.status === 'UPCOMING'
        ? // Pre-created seasons start UPCOMING; rollover is what opens them.
          await tx.season.update({
            where: { year },
            data: { status: 'OPEN', ...(betsCloseAt ? { betsCloseAt } : {}) },
          })
        : existing
      : await tx.season.create({
          data: {
            year,
            status: 'OPEN',
            betsCloseAt: betsCloseAt ?? defaultBetsCloseAt(year),
          },
        })

    const { count } = await tx.groupSeason.createMany({
      data: missing.map((groupId) => ({
        groupId,
        year,
        deadlineAt: season.betsCloseAt,
        rulesSnapshot: snapshotsByGroup.get(groupId) ?? [],
      })),
      skipDuplicates: true,
    })
    // Legacy column kept in sync until it is retired.
    await tx.betGroup.updateMany({
      where: { id: { in: missing } },
      data: { deadlineAt: season.betsCloseAt },
    })

    return { year, seasonCreated, groupsCarriedOver: count }
  }, TX_OPTIONS)
}

// ============================================================================
// CRON
// ============================================================================

export interface CronReport {
  locked: number[]
  activeYear: number | null
  action:
    | 'none'
    | 'waiting-for-season-end'
    | 'waiting-for-final-table'
    | 'closed-and-rolled-over'
    | 'rolled-over'
  closed?: CloseSeasonResult
  rollover?: RolloverResult
  warning?: string
}

/**
 * Daily job. Locks seasons whose deadline passed, then, once the league
 * table is final, closes the LOCKED season and opens the next one.
 */
export async function runSeasonCron(now = new Date()): Promise<CronReport> {
  const locked = await lockExpiredSeasons(now)
  const active = await getActiveSeason()
  const report: CronReport = {
    locked,
    activeYear: active?.year ?? null,
    action: 'none',
  }

  if (!active) return report

  // A season closed earlier whose rollover did not complete: finish it.
  if (active.status === 'FINISHED') {
    report.rollover = await rolloverSeason(active.year)
    report.action = 'rolled-over'
    return report
  }

  // A pre-created UPCOMING season becomes "active" (newest of any status)
  // once the previous one is FINISHED and nothing is OPEN/LOCKED. Without
  // this branch the cron would never open it: roll the previous year over.
  if (active.status === 'UPCOMING') {
    const previous = await getSeasonByYear(active.year - 1)
    if (previous?.status === 'FINISHED') {
      report.rollover = await rolloverSeason(previous.year)
      report.action = 'rolled-over'
    }
    return report
  }

  if (active.status !== 'LOCKED') return report

  if (now < autoCloseNotBefore(active.year)) {
    report.action = 'waiting-for-season-end'
    return report
  }

  const maxMissingMatches = missingMatchesTolerance(active.year, now)

  // Empty while the source still shows the previous season's table.
  const table = await getLiveStandings(active.year, { fresh: true })
  if (!isTableComplete(table, maxMissingMatches)) {
    report.action = 'waiting-for-final-table'
    if (now >= startOfYear(active.year + 1)) {
      report.warning =
        `Season ${active.year} is still LOCKED after the year ended and the ` +
        `live table is not final. Close it manually with the final standings.`
      console.error(report.warning)
    }
    return report
  }

  report.closed = await closeSeason(active.year, {
    standings: table,
    maxMissingMatches,
  })
  report.rollover = await rolloverSeason(active.year)
  report.action = 'closed-and-rolled-over'
  return report
}
