import { fetchGloboStandings } from '@/lib/globo-esporte'
import { prisma } from '@/lib/prisma'
import { getActiveSeason } from '@/lib/season'
import { getLiveStandings, isPreviousSeasonTable } from '@/lib/standings'
import { computeLeaderboard } from '@/repositories/brazuerao.repository'
import { buildRulesSnapshot } from '@/repositories/group-season.repository'
import { TeamPositionAPIResponse } from '@/types/api'
import { Prisma } from '@prisma/client'

/**
 * Season lifecycle: LOCKED -> (close) FINISHED -> (rollover) next year OPEN.
 * Every step is idempotent so the cron can safely run daily and a manual
 * override can be repeated.
 */

/** Default bets deadline for a new season: Jan 28, 17:59:59 BRT. */
const defaultBetsCloseAt = (year: number) =>
  new Date(`${year}-01-28T20:59:59.000Z`)

/** Generous limits: closing and rollover write rows for every group. */
const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 }

/**
 * Earliest moment the cron may close a season on its own. The Brasileirão
 * ends around December 10; a finished-looking table before November can only
 * be a stale one.
 */
const autoCloseNotBefore = (year: number) => new Date(Date.UTC(year, 10, 1))

/** Groups scored or snapshotted at once: bounded so a big close never
 * floods the database connection pool. */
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

/** A round-robin table is final when every team has played 2 * (n - 1). */
export function isTableComplete(table: TeamPositionAPIResponse[]): boolean {
  if (table.length < 2) return false
  const rounds = 2 * (table.length - 1)
  return table.every((team) => team.played === rounds)
}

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
  /** Skip the status and "table is complete" checks, and allow re-closing. */
  force?: boolean
}

export type CloseSeasonResult =
  | { closed: true; year: number; groups: number; results: number }
  | { closed: false; year: number; reason: 'already-closed' }

/**
 * Freezes a season: stores the final table, writes every group's ranking to
 * GroupSeasonResult and marks the season FINISHED. All-or-nothing.
 */
export async function closeSeason(
  year: number,
  { standings, force = false }: CloseSeasonOptions = {}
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
    standings ?? (Array.isArray(stored) ? stored : await fetchGloboStandings())

  if (!force) {
    if (!isTableComplete(table)) {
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

  // Score everything first (read-only) so the write transaction stays short.
  const groupSeasons = await prisma.groupSeason.findMany({
    where: { year },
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

  const ids = groupSeasons.map((groupSeason) => groupSeason.id)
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

  // A fixed handful of statements, whatever the number of groups.
  const closedAt = new Date()
  await prisma.$transaction(async (tx) => {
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
      data: { closedAt },
    })
  }, TX_OPTIONS)

  return {
    closed: true,
    year,
    groups: groupSeasons.length,
    results: results.length,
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
 * Re-running only fills in groups that are still missing.
 */
export async function rolloverSeason(
  fromYear: number,
  { betsCloseAt, force = false }: RolloverOptions = {}
): Promise<RolloverResult> {
  const from = await prisma.season.findUnique({ where: { year: fromYear } })
  if (!from) throw new Error(`Season ${fromYear} not found`)
  if (from.status !== 'FINISHED' && !force) {
    throw new Error(`Season ${fromYear} must be closed before rolling over`)
  }

  const year = fromYear + 1

  // Reads first, outside the transaction: which groups still need a row,
  // and the rules each of them carries into the new season.
  const [participants, alreadyCarried] = await Promise.all([
    prisma.groupSeason.findMany({
      where: { year: fromYear },
      select: { groupId: true },
    }),
    prisma.groupSeason.findMany({ where: { year }, select: { groupId: true } }),
  ])
  const carriedIds = new Set(alreadyCarried.map((row) => row.groupId))
  const missing = participants
    .map((row) => row.groupId)
    .filter((groupId) => !carriedIds.has(groupId))
  const snapshots = await mapLimit(missing, CONCURRENCY, async (groupId) => ({
    groupId,
    rulesSnapshot: await buildRulesSnapshot(groupId),
  }))

  return prisma.$transaction(async (tx) => {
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
      data: snapshots.map(({ groupId, rulesSnapshot }) => ({
        groupId,
        year,
        deadlineAt: season.betsCloseAt,
        rulesSnapshot,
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

  if (active.status !== 'LOCKED') return report

  if (now < autoCloseNotBefore(active.year)) {
    report.action = 'waiting-for-season-end'
    return report
  }

  // Empty while the source still shows the previous season's table.
  const table = await getLiveStandings(active.year)
  if (!isTableComplete(table)) {
    report.action = 'waiting-for-final-table'
    if (now.getFullYear() > active.year) {
      // The source rolled over to a new season before we froze this one.
      report.warning =
        `Season ${active.year} is still LOCKED in ${now.getFullYear()} and the ` +
        `live table is not final. Close it manually with the final standings.`
      console.error(report.warning)
    }
    return report
  }

  report.closed = await closeSeason(active.year, { standings: table })
  report.rollover = await rolloverSeason(active.year)
  report.action = 'closed-and-rolled-over'
  return report
}
