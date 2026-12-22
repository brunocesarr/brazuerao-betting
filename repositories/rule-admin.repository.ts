import { prisma } from '@/lib/prisma'
import { normalizeRuleInput, type RuleInput } from '@/lib/rule-schemas'
import { getActiveSeasonYear } from '@/lib/season'
import { buildRulesSnapshots } from '@/repositories/group-season.repository'
import { Prisma, type ScoringRule } from '@prisma/client'

/**
 * Rule management that never changes a bet already placed:
 *
 * - A ScoringRule row is never edited in place. Editing creates a new
 *   version, deactivates the old one and moves the group links to it.
 * - Deleting only deactivates the rule and unlinks it from the groups.
 * - Scoring reads GroupSeason.rulesSnapshot (frozen per group and season).
 *   A snapshot is only rebuilt while the group-season is not closed AND
 *   nobody has bet in it yet; otherwise changes apply from the next season
 *   (the rollover snapshots the group's links).
 */

type Tx = Prisma.TransactionClient | typeof prisma

const TX_OPTIONS = {
  timeout: 60_000,
  maxWait: 10_000,
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
}

export class RuleNotFoundError extends Error {
  constructor() {
    super('Regra não encontrada')
    this.name = 'RuleNotFoundError'
  }
}

export class InvalidRulesError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidRulesError'
  }
}

export interface RefreshedSnapshots {
  year: number
  groupIds: string[]
}

export interface AdminRuleDTO {
  id: string
  ruleType: string
  description: string
  points: number
  priority: number
  ranges: { rangeStart: number; rangeEnd: number }[] | null
  isDefault: boolean
  isActive: boolean
  createdAt: string
  groupsCount: number
}

// ============================================================================
// HELPERS
// ============================================================================

const parseRanges = (ranges: Prisma.JsonValue | null) => {
  if (ranges == null) return null
  if (typeof ranges !== 'string') return ranges as AdminRuleDTO['ranges']
  try {
    return JSON.parse(ranges) as AdminRuleDTO['ranges']
  } catch {
    return null
  }
}

const toAdminRule = (rule: ScoringRule, groupsCount: number): AdminRuleDTO => ({
  id: rule.id,
  ruleType: rule.ruleType,
  description: rule.description,
  points: rule.points,
  priority: rule.priority,
  ranges: parseRanges(rule.ranges),
  isDefault: rule.isDefault,
  isActive: rule.isActive,
  createdAt: rule.createdAt.toISOString(),
  groupsCount,
})

const toRuleData = (input: RuleInput) => ({
  ruleType: input.ruleType,
  description: input.description,
  points: input.points,
  priority: input.priority,
  ranges: input.ranges?.length
    ? (input.ranges as unknown as Prisma.InputJsonValue)
    : Prisma.DbNull,
  isDefault: input.isDefault,
  isActive: true,
})

const sameRule = (rule: ScoringRule, input: RuleInput) =>
  rule.ruleType === input.ruleType &&
  rule.description === input.description &&
  rule.points === input.points &&
  rule.priority === input.priority &&
  rule.isDefault === input.isDefault &&
  JSON.stringify(parseRanges(rule.ranges) ?? null) ===
    JSON.stringify(input.ranges ?? null)

/** Seasons whose snapshots may still change (not FINISHED). */
async function openSeasonYears(client: Tx): Promise<number[]> {
  const seasons = await client.season.findMany({
    where: { status: { not: 'FINISHED' } },
    select: { year: true },
  })
  return seasons.map((season) => season.year)
}

/**
 * Groups whose season `year` is not closed and has no bet at all: neither
 * a group bet nor a default bet (groupId null) of one of its members.
 */
export async function findUnplayedGroupIds(
  client: Tx,
  year: number,
  groupIds?: string[]
): Promise<string[]> {
  const rows = await client.groupSeason.findMany({
    where: {
      year,
      closedAt: null,
      ...(groupIds ? { groupId: { in: groupIds } } : {}),
    },
    select: { groupId: true },
  })
  if (rows.length === 0) return []

  const ids = rows.map((row) => row.groupId)
  const [groupBets, membersWithDefaultBet] = await Promise.all([
    client.bet.findMany({
      where: { season: year, groupId: { in: ids } },
      select: { groupId: true },
      distinct: ['groupId'],
    }),
    client.userBetGroup.findMany({
      where: {
        groupId: { in: ids },
        // Rejected people are kept (blocked) but are not members.
        requestStatus: { status: { not: 'REJECTED' } },
        user: { bets: { some: { season: year, groupId: null } } },
      },
      select: { groupId: true },
      distinct: ['groupId'],
    }),
  ])

  const played = new Set<string>()
  groupBets.forEach((bet) => bet.groupId && played.add(bet.groupId))
  membersWithDefaultBet.forEach((member) => played.add(member.groupId))

  return ids.filter((id) => !played.has(id))
}

/** Rebuilds the snapshots nobody has bet against yet (see file header). */
export async function refreshUnplayedSnapshots(
  client: Tx,
  groupIds?: string[]
): Promise<RefreshedSnapshots[]> {
  const refreshed: RefreshedSnapshots[] = []

  for (const year of await openSeasonYears(client)) {
    const fresh = await findUnplayedGroupIds(client, year, groupIds)
    if (fresh.length === 0) continue

    const snapshots = await buildRulesSnapshots(fresh, client)
    for (const groupId of fresh) {
      await client.groupSeason.update({
        where: { groupId_year: { groupId, year } },
        data: { rulesSnapshot: snapshots.get(groupId) ?? [] },
      })
    }
    refreshed.push({ year, groupIds: fresh })
  }

  return refreshed
}

// ============================================================================
// SITE ADMIN: CATALOG
// ============================================================================

export async function listRulesForAdmin(): Promise<AdminRuleDTO[]> {
  const rules = await prisma.scoringRule.findMany({
    orderBy: [{ isActive: 'desc' }, { priority: 'asc' }, { createdAt: 'desc' }],
    include: { _count: { select: { scoringRuleBetGroups: true } } },
  })
  return rules.map((rule) =>
    toAdminRule(rule, rule._count.scoringRuleBetGroups)
  )
}

export async function createScoringRule(
  input: RuleInput,
  { linkToAllGroups = false }: { linkToAllGroups?: boolean } = {}
) {
  const data = normalizeRuleInput(input)

  return prisma.$transaction(async (tx) => {
    const rule = await tx.scoringRule.create({ data: toRuleData(data) })

    let groupIds: string[] = []
    if (linkToAllGroups) {
      groupIds = (await tx.betGroup.findMany({ select: { id: true } })).map(
        (group) => group.id
      )
      if (groupIds.length > 0) {
        await tx.scoringRuleBetGroup.createMany({
          data: groupIds.map((groupId) => ({ groupId, ruleId: rule.id })),
          skipDuplicates: true,
        })
      }
    }

    const refreshed =
      groupIds.length > 0 ? await refreshUnplayedSnapshots(tx, groupIds) : []

    return {
      rule: toAdminRule(rule, groupIds.length),
      groupsAffected: groupIds.length,
      refreshed,
      unchanged: false,
    }
  }, TX_OPTIONS)
}

/** Saves the edit as a NEW version; bets scored with the old one keep it. */
export async function updateScoringRule(ruleId: string, input: RuleInput) {
  const data = normalizeRuleInput(input)

  return prisma.$transaction(async (tx) => {
    const current = await tx.scoringRule.findUnique({ where: { id: ruleId } })
    if (!current || !current.isActive) throw new RuleNotFoundError()

    const links = await tx.scoringRuleBetGroup.findMany({
      where: { ruleId },
      select: { groupId: true },
    })
    const groupIds = links.map((link) => link.groupId)

    if (sameRule(current, data)) {
      return {
        rule: toAdminRule(current, groupIds.length),
        groupsAffected: 0,
        refreshed: [] as RefreshedSnapshots[],
        unchanged: true,
      }
    }

    const next = await tx.scoringRule.create({ data: toRuleData(data) })
    await tx.scoringRule.update({
      where: { id: ruleId },
      data: { isActive: false },
    })

    if (groupIds.length > 0) {
      await tx.scoringRuleBetGroup.createMany({
        data: groupIds.map((groupId) => ({ groupId, ruleId: next.id })),
        skipDuplicates: true,
      })
      await tx.scoringRuleBetGroup.deleteMany({ where: { ruleId } })
    }

    const refreshed =
      groupIds.length > 0 ? await refreshUnplayedSnapshots(tx, groupIds) : []

    return {
      rule: toAdminRule(next, groupIds.length),
      groupsAffected: groupIds.length,
      refreshed,
      unchanged: false,
    }
  }, TX_OPTIONS)
}

/** Soft delete: history (snapshots, results) is untouched. */
export async function deleteScoringRule(ruleId: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.scoringRule.findUnique({ where: { id: ruleId } })
    if (!current || !current.isActive) throw new RuleNotFoundError()

    const links = await tx.scoringRuleBetGroup.findMany({
      where: { ruleId },
      select: { groupId: true },
    })
    const groupIds = links.map((link) => link.groupId)

    await tx.scoringRule.update({
      where: { id: ruleId },
      data: { isActive: false },
    })
    await tx.scoringRuleBetGroup.deleteMany({ where: { ruleId } })

    const refreshed =
      groupIds.length > 0 ? await refreshUnplayedSnapshots(tx, groupIds) : []

    return { groupsAffected: groupIds.length, refreshed }
  }, TX_OPTIONS)
}

// ============================================================================
// GROUP ADMIN: WHICH RULES THE GROUP USES
// ============================================================================

export async function getGroupRuleSettings(groupId: string) {
  const activeYear = await getActiveSeasonYear()
  const [links, season] = await Promise.all([
    prisma.scoringRuleBetGroup.findMany({
      where: { groupId, scoringRule: { isActive: true } },
      select: { ruleId: true },
    }),
    prisma.season.findUnique({ where: { year: activeYear } }),
  ])

  const appliesNow =
    !!season &&
    season.status !== 'FINISHED' &&
    (await findUnplayedGroupIds(prisma, activeYear, [groupId])).includes(
      groupId
    )

  return {
    ruleIds: links.map((link) => link.ruleId),
    activeYear,
    appliesNow,
  }
}

/** Default rules are always kept. Returns where the change already applies. */
export async function setGroupRules(groupId: string, ruleIds: string[]) {
  const requested = Array.from(new Set(ruleIds))
  const activeYear = await getActiveSeasonYear()

  const result = await prisma.$transaction(async (tx) => {
    const [valid, defaults, current] = await Promise.all([
      tx.scoringRule.findMany({
        where: { id: { in: requested }, isActive: true },
        select: { id: true },
      }),
      tx.scoringRule.findMany({
        where: { isDefault: true, isActive: true },
        select: { id: true },
      }),
      tx.scoringRuleBetGroup.findMany({
        where: { groupId },
        select: { ruleId: true },
      }),
    ])

    if (valid.length !== requested.length) {
      throw new InvalidRulesError(
        'Uma ou mais regras não existem mais. Recarregue a página.'
      )
    }

    const next = Array.from(
      new Set([...valid.map((r) => r.id), ...defaults.map((r) => r.id)])
    )
    if (next.length === 0) {
      throw new InvalidRulesError('Selecione pelo menos uma regra.')
    }

    const currentIds = new Set(current.map((link) => link.ruleId))
    const changed =
      next.length !== currentIds.size || next.some((id) => !currentIds.has(id))

    if (!changed) {
      return { changed: false, ruleIds: next, refreshed: [] }
    }

    await tx.scoringRuleBetGroup.deleteMany({
      where: { groupId, ruleId: { notIn: next } },
    })
    await tx.scoringRuleBetGroup.createMany({
      data: next.map((ruleId) => ({ groupId, ruleId })),
      skipDuplicates: true,
    })

    const refreshed = await refreshUnplayedSnapshots(tx, [groupId])
    return { changed: true, ruleIds: next, refreshed }
  }, TX_OPTIONS)

  return {
    ...result,
    activeYear,
    appliedNow: result.refreshed.some(
      (entry) => entry.year === activeYear && entry.groupIds.includes(groupId)
    ),
  }
}
