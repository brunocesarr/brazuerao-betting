import { prisma } from '@/lib/prisma'
import { getActiveSeasonYear } from '@/lib/season'
import { getAllBetRulesByGroupId } from '@/repositories/rules.repository'
import { type BetRuleDBModel } from '@/types/entities'
import { type GroupSeason, type Prisma } from '@prisma/client'

type Tx = Prisma.TransactionClient | typeof prisma

/**
 * Extra rules of a group in one season: which are on (both off by default)
 * and how they are tuned. null points = automatic (highest rule value + 1).
 */
export interface SpecialRuleSettings {
  bonus: boolean
  kamikaze: boolean
  bonusPoints: number | null
  /** A correct kamikaze is worth this many times the position's points. */
  kamikazeMultiplier: number
  kamikazePenalty: number | null
}

export const NO_SPECIAL_RULES: SpecialRuleSettings = {
  bonus: false,
  kamikaze: false,
  bonusPoints: null,
  kamikazeMultiplier: 3,
  kamikazePenalty: null,
}

type SpecialColumns = Pick<
  GroupSeason,
  | 'bonusRuleEnabled'
  | 'kamikazeRuleEnabled'
  | 'bonusPoints'
  | 'kamikazeMultiplier'
  | 'kamikazePenalty'
>

/** GroupSeason columns -> settings (defaults without an entry). */
export const specialSettingsOf = (
  groupSeason: SpecialColumns | null | undefined
): SpecialRuleSettings =>
  groupSeason
    ? {
        bonus: groupSeason.bonusRuleEnabled,
        kamikaze: groupSeason.kamikazeRuleEnabled,
        bonusPoints: groupSeason.bonusPoints,
        kamikazeMultiplier: groupSeason.kamikazeMultiplier,
        kamikazePenalty: groupSeason.kamikazePenalty,
      }
    : NO_SPECIAL_RULES

/** Settings -> GroupSeason columns. */
export const specialColumnsOf = (settings: SpecialRuleSettings) => ({
  bonusRuleEnabled: settings.bonus,
  kamikazeRuleEnabled: settings.kamikaze,
  bonusPoints: settings.bonusPoints,
  kamikazeMultiplier: settings.kamikazeMultiplier,
  kamikazePenalty: settings.kamikazePenalty,
})

/** Thrown when extra rules are changed after the season's deadline. */
export class SpecialRulesLockedError extends Error {
  constructor(
    message = 'Extra rules can only be changed until the season deadline'
  ) {
    super(message)
    this.name = 'SpecialRulesLockedError'
  }
}

type RuleLink = Prisma.ScoringRuleBetGroupGetPayload<{
  include: { scoringRule: true }
}>

/** Serializes a group's rule links into the frozen snapshot format. */
const toRulesSnapshot = (links: RuleLink[]): Prisma.InputJsonValue =>
  links
    .map(({ scoringRule: r }) => ({
      id: r.id,
      ruleType: r.ruleType,
      description: r.description,
      points: r.points,
      priority: r.priority,
      ranges: parseRanges(r.ranges),
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
    }))
    .sort((a, b) => a.priority - b.priority) as Prisma.InputJsonValue

/**
 * Copies the rules a group is linked to into a JSON-serializable snapshot,
 * so later edits to ScoringRule rows never change a season already played.
 */
export const buildRulesSnapshot = async (
  groupId: string,
  client: Tx = prisma
): Promise<Prisma.InputJsonValue> => {
  const links = await client.scoringRuleBetGroup.findMany({
    where: { groupId },
    include: { scoringRule: true },
  })

  return toRulesSnapshot(links)
}

/**
 * Same as `buildRulesSnapshot` for many groups in a single query. Every
 * requested group gets an entry (an empty snapshot when it has no rules).
 * Used by the rollover so a season with many groups does not issue one
 * query per group inside its transaction.
 */
export const buildRulesSnapshots = async (
  groupIds: string[],
  client: Tx = prisma
): Promise<Map<string, Prisma.InputJsonValue>> => {
  const snapshots = new Map<string, Prisma.InputJsonValue>()
  if (groupIds.length === 0) return snapshots

  const links = await client.scoringRuleBetGroup.findMany({
    where: { groupId: { in: groupIds } },
    include: { scoringRule: true },
  })

  const linksByGroup = new Map<string, RuleLink[]>()
  groupIds.forEach((groupId) => linksByGroup.set(groupId, []))
  links.forEach((link) => linksByGroup.get(link.groupId)?.push(link))

  // forEach instead of spreading the Map: works with any tsconfig `target`
  // (no `downlevelIteration` needed).
  linksByGroup.forEach((groupLinks, groupId) => {
    snapshots.set(groupId, toRulesSnapshot(groupLinks))
  })

  return snapshots
}

/**
 * Creates the group's entry for a season if missing. Idempotent: an existing
 * entry is returned untouched (deadline and snapshot are never overwritten).
 */
export const ensureGroupSeason = async (
  groupId: string,
  year: number,
  deadlineAt: Date,
  client: Tx = prisma,
  special: SpecialRuleSettings = NO_SPECIAL_RULES
): Promise<GroupSeason> => {
  const existing = await client.groupSeason.findUnique({
    where: { groupId_year: { groupId, year } },
  })
  if (existing) return existing

  return client.groupSeason.create({
    data: {
      groupId,
      year,
      deadlineAt,
      rulesSnapshot: await buildRulesSnapshot(groupId, client),
      ...specialColumnsOf(special),
    },
  })
}

// ============================================================================
// DEADLINES: GroupSeason is the source of truth. BetGroup.deadlineAt is a
// legacy mirror of the ACTIVE season's deadline, kept until the column is
// retired. Every deadline write must go through `setGroupSeasonDeadline`
// (or `mirrorLegacyDeadlines` for batches), never touch the column directly.
// ============================================================================

/**
 * Copies a deadline into the legacy BetGroup column for many groups.
 * Pass a transaction client so it commits with the GroupSeason write.
 */
export const mirrorLegacyDeadlines = async (
  groupIds: string[],
  deadlineAt: Date,
  client: Tx = prisma
): Promise<number> => {
  if (groupIds.length === 0) return 0
  const { count } = await client.betGroup.updateMany({
    where: { id: { in: groupIds } },
    data: { deadlineAt },
  })
  return count
}

/**
 * Sets a group's deadline for a season: creates the GroupSeason entry when
 * missing, updates it, and mirrors the value into the legacy column.
 * `mirrorLegacy: false` for seasons that are not the active one.
 */
export const setGroupSeasonDeadline = async (
  groupId: string,
  year: number,
  deadlineAt: Date,
  client: Tx = prisma,
  { mirrorLegacy = true }: { mirrorLegacy?: boolean } = {}
): Promise<GroupSeason> => {
  await ensureGroupSeason(groupId, year, deadlineAt, client)

  const groupSeason = await client.groupSeason.update({
    where: { groupId_year: { groupId, year } },
    data: { deadlineAt },
  })

  if (mirrorLegacy) await mirrorLegacyDeadlines([groupId], deadlineAt, client)
  return groupSeason
}

export interface DeadlineDrift {
  groupId: string
  seasonDeadline: Date
  legacyDeadline: Date
}

/**
 * Open group-seasons whose legacy BetGroup.deadlineAt no longer matches.
 * Closed ones are ignored: their deadline is history.
 */
export const findLegacyDeadlineDrift = async (
  year: number,
  client: Tx = prisma
): Promise<DeadlineDrift[]> => {
  const rows = await client.groupSeason.findMany({
    where: { year, closedAt: null },
    select: {
      groupId: true,
      deadlineAt: true,
      group: { select: { deadlineAt: true } },
    },
  })

  return rows
    .filter(
      (row) => row.group.deadlineAt.getTime() !== row.deadlineAt.getTime()
    )
    .map((row) => ({
      groupId: row.groupId,
      seasonDeadline: row.deadlineAt,
      legacyDeadline: row.group.deadlineAt,
    }))
}

/**
 * Realigns the legacy column with GroupSeason. Conditional on the value
 * read, so a concurrent deadline edit is never overwritten with stale data.
 * Returns how many groups were fixed.
 */
export const repairLegacyDeadlineDrift = async (
  year: number,
  client: Tx = prisma
): Promise<number> => {
  const drift = await findLegacyDeadlineDrift(year, client)
  let repaired = 0

  for (const row of drift) {
    const { count } = await client.betGroup.updateMany({
      where: { id: row.groupId, deadlineAt: row.legacyDeadline },
      data: { deadlineAt: row.seasonDeadline },
    })
    repaired += count
  }

  return repaired
}

export const getGroupSeason = async (groupId: string, year: number) =>
  prisma.groupSeason.findUnique({
    where: { groupId_year: { groupId, year } },
  })

/**
 * Deadlines per group for a season. Groups without an entry are absent from
 * the map; callers fall back to the legacy BetGroup.deadlineAt.
 */
export const getDeadlinesByGroup = async (
  groupIds: string[],
  year?: number
): Promise<Map<string, Date>> => {
  const season = year ?? (await getActiveSeasonYear())
  const rows = await prisma.groupSeason.findMany({
    where: { year: season, groupId: { in: groupIds } },
    select: { groupId: true, deadlineAt: true },
  })
  return new Map(rows.map((row) => [row.groupId, row.deadlineAt]))
}

/** Deadline for one group in a season, with legacy fallback. */
export const getGroupDeadline = async (
  groupId: string,
  year: number
): Promise<Date> => {
  const groupSeason = await getGroupSeason(groupId, year)
  if (groupSeason) return groupSeason.deadlineAt

  const group = await prisma.betGroup.findFirstOrThrow({
    where: { id: groupId },
    select: { deadlineAt: true },
  })
  return group.deadlineAt
}

/**
 * Rules used to score a group in a season: the frozen snapshot when it
 * exists, otherwise the live rule links (legacy groups without an entry).
 */
export const getGroupSeasonRules = async (
  groupId: string,
  year: number
): Promise<BetRuleDBModel[]> => {
  const groupSeason = await getGroupSeason(groupId, year)

  if (!groupSeason) return getAllBetRulesByGroupId(groupId)

  const snapshot = groupSeason.rulesSnapshot as unknown as (Omit<
    BetRuleDBModel,
    'createdAt'
  > & { createdAt: string })[]

  return snapshot.map((rule) => ({
    ...rule,
    // Backfilled rows may carry ranges as a JSON-encoded string (see seed).
    ranges: parseRanges(rule.ranges as Prisma.JsonValue | null),
    createdAt: new Date(rule.createdAt),
  }))
}

/**
 * Frozen ranking for a closed group-season, in original display order.
 * Returns null while the season is still open (caller computes live).
 */
export const getFrozenLeaderboard = async (groupId: string, year: number) => {
  const groupSeason = await prisma.groupSeason.findUnique({
    where: { groupId_year: { groupId, year } },
    include: { results: { orderBy: { sortOrder: 'asc' } } },
  })
  if (!groupSeason?.closedAt) return null

  return groupSeason.results.map((result) => ({
    userId: result.userId,
    username: result.username,
    groupId,
    predictions: result.predictions as string[],
    totalScore: result.totalScore,
    score: result.score as { ruleId: string; score: number; teams: string[] }[],
    position: result.position,
  }))
}

export interface GroupHistoryEntry {
  year: number
  seasonStatus: string
  /** True once the season is frozen; rankings come from saved results. */
  closed: boolean
  deadlineAt: Date
  participants: number
  /** Everyone tied for first place (empty until the season is closed). */
  winners: { userId: string; username: string; totalScore: number }[]
  /**
   * Everyone tied for last place: who pays. Empty until the season is
   * closed, and when there is no last place (one participant, or everyone
   * tied for first).
   */
  payers: { userId: string; username: string; totalScore: number }[]
  /** The viewer's own result, when they took part in a closed season. */
  me: { position: number; totalScore: number } | null
}

type HistoryResult = {
  userId: string
  username: string
  position: number
  totalScore: number
}

const toPeople = (results: HistoryResult[]) =>
  results.map(({ userId, username, totalScore }) => ({
    userId,
    username,
    totalScore,
  }))

/**
 * One entry per season the group took part in, newest first. Open seasons
 * only report participation; rankings exist once a season is closed.
 */
export const getGroupHistory = async (
  groupId: string,
  viewerId?: string | null
): Promise<GroupHistoryEntry[]> => {
  const [groupSeasons, betCounts] = await Promise.all([
    prisma.groupSeason.findMany({
      where: { groupId },
      orderBy: { year: 'desc' },
      include: {
        season: { select: { status: true } },
        results: {
          orderBy: { sortOrder: 'asc' },
          select: {
            userId: true,
            username: true,
            position: true,
            totalScore: true,
          },
        },
      },
    }),
    prisma.bet.groupBy({
      by: ['season'],
      where: { groupId },
      _count: { _all: true },
    }),
  ])
  const betsByYear = new Map(betCounts.map((c) => [c.season, c._count._all]))

  return groupSeasons.map((gs) => {
    const closed = gs.closedAt !== null
    const mine = viewerId
      ? gs.results.find((r) => r.userId === viewerId)
      : undefined
    // Positions are shared on ties (1, 1, 3), so the last place may be
    // shared too. Position 1 is never "last".
    const lastPosition = gs.results.reduce(
      (max, r) => Math.max(max, r.position),
      0
    )

    return {
      year: gs.year,
      seasonStatus: gs.season.status,
      closed,
      deadlineAt: gs.deadlineAt,
      participants: closed ? gs.results.length : (betsByYear.get(gs.year) ?? 0),
      winners: toPeople(gs.results.filter((r) => r.position === 1)),
      payers:
        lastPosition > 1
          ? toPeople(gs.results.filter((r) => r.position === lastPosition))
          : [],
      me: mine
        ? { position: mine.position, totalScore: mine.totalScore }
        : null,
    }
  })
}

/**
 * Ranges may be stored as a JSON array or as a JSON-encoded string (legacy
 * seed). Malformed values are logged and ignored instead of crashing scoring.
 */
const parseRanges = (ranges: Prisma.JsonValue | null) => {
  if (typeof ranges !== 'string') return ranges ?? undefined
  try {
    return JSON.parse(ranges)
  } catch (error) {
    console.error(
      '[group-season] invalid ranges JSON, ignoring:',
      ranges,
      error
    )
    return undefined
  }
}

/** Extra rules in force for a group in a season (all off without an entry). */
export const getSpecialRuleSettings = async (
  groupId: string,
  year: number
): Promise<SpecialRuleSettings> =>
  specialSettingsOf(await getGroupSeason(groupId, year))
