import { assertGroupManager, GroupForbiddenError } from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import {
  getGroupSeason,
  getGroupSeasonRules,
  specialSettingsOf,
} from '@/repositories/group-season.repository'
import { resolveSpecialAmounts } from '@/services/scoring.service'
import { type Prisma, type SpecialPickKind } from '@prisma/client'

/**
 * Extra picks (bonus favorite team, kamikaze) of a group's members.
 * The rules are per group AND per season (GroupSeason flags). Picks lock at
 * the group's deadline like regular bets, are visible to every approved
 * member, and a BONUS pick can be contested by members and denied by a
 * group admin until the group's season is frozen.
 */

export class SpecialRuleDisabledError extends Error {
  constructor(message = 'This extra rule is not enabled for the group season') {
    super(message)
    this.name = 'SpecialRuleDisabledError'
  }
}

export class SpecialPickDeadlineError extends Error {
  constructor(message = 'Deadline date expired.') {
    super(message)
    this.name = 'SpecialPickDeadlineError'
  }
}

export class SpecialPickNotFoundError extends Error {
  constructor(message = 'Special pick not found') {
    super(message)
    this.name = 'SpecialPickNotFoundError'
  }
}

/** Contesting/denying something that cannot be (own pick, kamikaze, frozen). */
export class SpecialPickAuditError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SpecialPickAuditError'
  }
}

type Tx = Prisma.TransactionClient | typeof prisma

const isEnabled = (
  groupSeason: { bonusRuleEnabled: boolean; kamikazeRuleEnabled: boolean },
  kind: SpecialPickKind
) =>
  kind === 'BONUS'
    ? groupSeason.bonusRuleEnabled
    : groupSeason.kamikazeRuleEnabled

/** Throws GroupForbiddenError unless the user is an APPROVED member. */
async function assertApprovedMember(userId: string, groupId: string, tx: Tx) {
  const relation = await tx.userBetGroup.findFirst({
    where: { userId, groupId, requestStatus: { status: 'APPROVED' } },
  })
  if (!relation) throw new GroupForbiddenError('Not a member of this group')
}

/** The group's season entry, or a domain error when picks cannot change. */
async function openGroupSeason(
  groupId: string,
  year: number,
  kind: SpecialPickKind
) {
  const groupSeason = await getGroupSeason(groupId, year)
  if (!groupSeason || !isEnabled(groupSeason, kind)) {
    throw new SpecialRuleDisabledError()
  }
  if (groupSeason.closedAt || groupSeason.deadlineAt.getTime() <= Date.now()) {
    throw new SpecialPickDeadlineError()
  }
  return groupSeason
}

export interface SpecialPickInput {
  groupId: string
  kind: SpecialPickKind
  team: string
  position: number
}

/**
 * Creates or replaces the user's pick of that kind. Changing a bonus pick
 * resets any audit on it (denial and contests were about the old team).
 */
export async function saveSpecialPick(
  userId: string,
  season: number,
  { groupId, kind, team, position }: SpecialPickInput
) {
  await assertApprovedMember(userId, groupId, prisma)
  await openGroupSeason(groupId, season, kind)

  return prisma.$transaction(async (tx) => {
    const where = {
      userId_groupId_season_kind: { userId, groupId, season, kind },
    }
    const existing = await tx.betSpecialPick.findUnique({ where })

    if (
      existing &&
      (existing.team !== team || existing.position !== position)
    ) {
      await tx.betSpecialPickContest.deleteMany({
        where: { pickId: existing.id },
      })
    }

    return tx.betSpecialPick.upsert({
      where,
      create: { userId, groupId, season, kind, team, position },
      update: {
        team,
        position,
        status: 'ACTIVE',
        deniedById: null,
        denyNote: null,
      },
    })
  })
}

/** Removes the user's pick (e.g. to opt out of the kamikaze). */
export async function deleteSpecialPick(
  userId: string,
  season: number,
  groupId: string,
  kind: SpecialPickKind
) {
  await assertApprovedMember(userId, groupId, prisma)
  await openGroupSeason(groupId, season, kind)

  const { count } = await prisma.betSpecialPick.deleteMany({
    where: { userId, groupId, season, kind },
  })
  if (count === 0) throw new SpecialPickNotFoundError()
}

/**
 * Every approved member's picks for the group and season, with the contests
 * on each. Only picks of rules enabled in that season are returned.
 */
export async function listGroupSpecialPicks(
  userId: string,
  groupId: string,
  season: number
) {
  await assertApprovedMember(userId, groupId, prisma)

  // Admins/ROOT may deny bonus picks; the UI uses this to show the controls.
  const canReview = await assertGroupManager(userId, groupId)
    .then(() => true)
    .catch(() => false)

  const groupSeason = await getGroupSeason(groupId, season)
  const settings = specialSettingsOf(groupSeason)
  const flags = { bonus: settings.bonus, kamikaze: settings.kamikaze }
  // The numbers in force (customized, or automatic from the season's rules).
  const config = resolveSpecialAmounts(
    await getGroupSeasonRules(groupId, season),
    settings
  )
  const base = {
    season,
    viewer: { userId, canReview },
    flags,
    config,
    deadlineAt: groupSeason?.deadlineAt ?? null,
    closedAt: groupSeason?.closedAt ?? null,
  }
  if (!flags.bonus && !flags.kamikaze) return { ...base, picks: [] }

  const kinds: SpecialPickKind[] = [
    ...(flags.bonus ? (['BONUS'] as const) : []),
    ...(flags.kamikaze ? (['KAMIKAZE'] as const) : []),
  ]
  const picks = await prisma.betSpecialPick.findMany({
    where: {
      groupId,
      season,
      kind: { in: kinds },
      user: {
        userBetGroups: {
          some: { groupId, requestStatus: { status: 'APPROVED' } },
        },
      },
    },
    include: {
      user: { select: { name: true } },
      contests: {
        orderBy: { createdAt: 'asc' },
        include: { user: { select: { name: true } } },
      },
    },
    orderBy: [{ createdAt: 'asc' }],
  })

  return {
    ...base,
    picks: picks.map((pick) => ({
      id: pick.id,
      userId: pick.userId,
      username: pick.user.name,
      kind: pick.kind,
      team: pick.team,
      position: pick.position,
      status: pick.status,
      denyNote: pick.denyNote,
      contests: pick.contests.map((contest) => ({
        userId: contest.userId,
        username: contest.user.name,
        reason: contest.reason,
        createdAt: contest.createdAt,
      })),
    })),
  }
}

/** A bonus pick the audit actions may act on, while the season is not frozen. */
async function loadAuditablePick(pickId: string, tx: Tx) {
  const pick = await tx.betSpecialPick.findUnique({ where: { id: pickId } })
  if (!pick) throw new SpecialPickNotFoundError()
  if (pick.kind !== 'BONUS') {
    throw new SpecialPickAuditError('Only bonus picks can be audited')
  }
  const groupSeason = await tx.groupSeason.findUnique({
    where: { groupId_year: { groupId: pick.groupId, year: pick.season } },
    select: { closedAt: true, bonusRuleEnabled: true },
  })
  if (!groupSeason?.bonusRuleEnabled) throw new SpecialRuleDisabledError()
  if (groupSeason.closedAt) {
    throw new SpecialPickAuditError('The season results are already frozen')
  }
  return pick
}

/**
 * A member questions someone else's bonus pick. Never changes the score:
 * only an admin denying the pick does. One contest per member and pick
 * (contesting again updates the reason).
 */
export async function contestSpecialPick(
  userId: string,
  pickId: string,
  reason: string
) {
  return prisma.$transaction(async (tx) => {
    const pick = await loadAuditablePick(pickId, tx)
    await assertApprovedMember(userId, pick.groupId, tx)
    if (pick.userId === userId) {
      throw new SpecialPickAuditError('You cannot contest your own pick')
    }

    return tx.betSpecialPickContest.upsert({
      where: { pickId_userId: { pickId, userId } },
      create: { pickId, userId, reason },
      update: { reason },
    })
  })
}

/** A member withdraws their own contest. */
export async function withdrawContest(userId: string, pickId: string) {
  await prisma.$transaction(async (tx) => {
    await loadAuditablePick(pickId, tx)
    await tx.betSpecialPickContest.deleteMany({ where: { pickId, userId } })
  })
}

/**
 * Admin decision on a bonus pick: DENY makes it score 0; KEEP confirms it
 * (and clears the contests, which are settled). Allowed after the deadline,
 * until the group's season is frozen.
 */
export async function reviewSpecialPick(
  adminId: string,
  pickId: string,
  action: 'DENY' | 'KEEP',
  note?: string
) {
  return prisma.$transaction(async (tx) => {
    const pick = await loadAuditablePick(pickId, tx)
    await assertGroupManager(adminId, pick.groupId, tx)
    // An admin judging their own pick could KEEP it and wipe the contests
    // against it: another admin of the group has to decide.
    if (pick.userId === adminId) {
      throw new SpecialPickAuditError(
        'Você não pode revisar a sua própria aposta extra'
      )
    }

    if (action === 'DENY') {
      return tx.betSpecialPick.update({
        where: { id: pickId },
        data: { status: 'DENIED', deniedById: adminId, denyNote: note ?? null },
      })
    }

    await tx.betSpecialPickContest.deleteMany({ where: { pickId } })
    return tx.betSpecialPick.update({
      where: { id: pickId },
      data: { status: 'ACTIVE', deniedById: null, denyNote: null },
    })
  })
}
