import { RequestStatusEnum } from '@/constants/constants'
import { generateInviteCode, isValidInviteCode } from '@/lib/group-invite'
import {
  assertGroupManager,
  assertGroupOwner,
  GroupForbiddenError,
  isGroupOwner,
  isManagerRole,
  ownsGroup,
} from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import {
  getActiveSeason,
  getActiveSeasonYear,
  SeasonClosedError,
} from '@/lib/season'
import {
  ensureGroupSeason,
  NO_SPECIAL_RULES,
  setGroupSeasonDeadline,
  specialColumnsOf,
  SpecialRulesLockedError,
  specialSettingsOf,
  type SpecialRuleSettings,
} from '@/repositories/group-season.repository'
import { type CurrentRequestBetGroup, type UserBetGroup } from '@/types/domain'
import {
  checkSecondHalfDeadline,
  checkSecondHalfSettings,
  secondHalfSettingsChanged,
  type SecondHalfSettings,
  type SecondHalfSettingsIssue,
} from '@/utils/second-half.utils'

/** Thrown when a group's bets for the active season are already closed. */
export class GroupBetsClosedError extends Error {
  constructor(message = 'Group bets are already closed') {
    super(message)
    this.name = 'GroupBetsClosedError'
  }
}

/** A change of the second-half mini-bolão settings that is not allowed. */
export class SecondHalfSettingsError extends Error {
  constructor(public readonly issue: SecondHalfSettingsIssue) {
    super(`Invalid second-half settings: ${issue}`)
    this.name = 'SecondHalfSettingsError'
  }
}

/** GroupSeason columns -> second-half settings (off without an entry). */
const secondHalfSettingsOf = (
  groupSeason:
    | { secondHalfEnabled: boolean; secondHalfDeadlineAt: Date | null }
    | null
    | undefined
): SecondHalfSettings => ({
  enabled: groupSeason?.secondHalfEnabled ?? false,
  deadlineAt: groupSeason?.secondHalfDeadlineAt ?? null,
})

/** Second-half settings as the fields exposed on a group. */
const secondHalfFieldsOf = (settings: SecondHalfSettings) => ({
  secondHalfEnabled: settings.enabled,
  secondHalfDeadlineAt: settings.deadlineAt,
})

/**
 * Thrown when the deadline of a season whose bets are already revealed
 * (deadline passed, or season closed) would change. Moving it forward
 * would let members rewrite bets after seeing everybody else's.
 */
export class GroupDeadlineLockedError extends Error {
  constructor(message = 'Group deadline is locked') {
    super(message)
    this.name = 'GroupDeadlineLockedError'
  }
}

/** Thrown when a new group's rules are unknown or inactive. */
export class InvalidGroupRulesError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidGroupRulesError'
  }
}

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: unknown }).code === 'P2002'

/** Below this difference two deadlines are the same (form round-trips). */
const DEADLINE_TOLERANCE_MS = 1000

// MARK: - Groups
/**
 * Replaces each group's deadline with the one set for the active season
 * (GroupSeason) and exposes when the group's season was finalized. Groups
 * without an entry keep the legacy BetGroup deadline.
 */
const withSeasonDeadlines = async <
  T extends { groupId: string; deadlineAt: Date },
>(
  groups: T[]
): Promise<
  (T & {
    seasonClosedAt: Date | null
  } & ReturnType<typeof specialFieldsOf> &
    ReturnType<typeof secondHalfFieldsOf>)[]
> => {
  if (groups.length === 0) return []

  const year = await getActiveSeasonYear()
  const rows = await prisma.groupSeason.findMany({
    where: { year, groupId: { in: groups.map((g) => g.groupId) } },
    select: {
      groupId: true,
      deadlineAt: true,
      closedAt: true,
      bonusRuleEnabled: true,
      kamikazeRuleEnabled: true,
      bonusPoints: true,
      kamikazeMultiplier: true,
      kamikazePenalty: true,
      secondHalfEnabled: true,
      secondHalfDeadlineAt: true,
    },
  })
  const byGroup = new Map(rows.map((row) => [row.groupId, row]))

  return groups.map((g) => {
    const groupSeason = byGroup.get(g.groupId)
    return {
      ...g,
      deadlineAt: groupSeason?.deadlineAt ?? g.deadlineAt,
      seasonClosedAt: groupSeason?.closedAt ?? null,
      ...specialFieldsOf(specialSettingsOf(groupSeason)),
      ...secondHalfFieldsOf(secondHalfSettingsOf(groupSeason)),
    }
  })
}

/** Extra-rule settings as the fields exposed on a group. */
const specialFieldsOf = (settings: SpecialRuleSettings) => {
  return {
    bonusRuleEnabled: settings.bonus,
    kamikazeRuleEnabled: settings.kamikaze,
    bonusPoints: settings.bonusPoints,
    kamikazeMultiplier: settings.kamikazeMultiplier,
    kamikazePenalty: settings.kamikazePenalty,
  }
}

export const getAllGroups = async (): Promise<UserBetGroup[]> => {
  try {
    const groups = await prisma.betGroup.findMany()

    return withSeasonDeadlines(
      groups.map((group) => {
        return {
          groupId: group.id,
          name: group.name,
          challenge: group.challenge,
          isPrivate: group.isPrivate,
          deadlineAt: group.deadlineAt,
          allowPublicViewing: group.allowPublicViewing,
        }
      })
    )
  } catch (error) {
    console.error('Get public groups error:', error)
    throw error
  }
}

export const getUserGroups = async (
  userId: string
): Promise<UserBetGroup[]> => {
  try {
    const userGroupRelations = await prisma.userBetGroup.findMany({
      where: {
        userId,
        // A rejection is kept only to block the user; it is not a group of
        // theirs.
        requestStatus: { status: { not: 'REJECTED' } },
      },
      orderBy: {
        updatedAt: 'desc',
      },
      include: {
        roleGroup: { select: { name: true } },
      },
    })
    const groups = await prisma.betGroup.findMany({
      where: {
        id: {
          in: userGroupRelations.map((relation) => relation.groupId),
        },
      },
    })

    const result = userGroupRelations
      .map((relation) => {
        const group = groups.find((group) => group.id === relation.groupId)
        if (!group) return null
        return {
          groupId: relation.groupId,
          name: group.name,
          challenge: group.challenge,
          isPrivate: group.isPrivate,
          deadlineAt: group.deadlineAt,
          allowPublicViewing: group.allowPublicViewing,
          userId: relation.userId,
          roleGroupId: relation.roleGroupId,
          requestStatusId: relation.requestStatusId,
          isOwner: ownsGroup(
            group.createdById,
            relation.userId,
            relation.roleGroup.name
          ),
        }
      })
      .filter((userGroup) => userGroup != null)

    return withSeasonDeadlines(result)
  } catch (error) {
    console.error('Get user groups error:', error)
    throw error
  }
}

export const getAllPublicUserGroups = async (): Promise<UserBetGroup[]> => {
  try {
    const groups = await prisma.betGroup.findMany({
      where: {
        isPrivate: false,
        allowPublicViewing: true,
      },
    })

    return withSeasonDeadlines(
      groups.map((group) => {
        return {
          groupId: group.id,
          name: group.name,
          challenge: group.challenge,
          isPrivate: group.isPrivate,
          deadlineAt: group.deadlineAt,
          allowPublicViewing: group.allowPublicViewing,
          userId: '',
          roleGroupId: '',
          requestStatusId: '',
        }
      })
    )
  } catch (error) {
    console.error('Get all public user groups error:', error)
    throw error
  }
}

export const updateBetGroup = async (
  userId: string,
  groupId: string,
  name: string,
  challenge: string | null | undefined,
  isPrivate: boolean,
  deadlineAt: Date,
  allowPublicViewing: boolean,
  special?: Partial<SpecialRuleSettings>,
  secondHalf?: Partial<SecondHalfSettings>
) => {
  try {
    // ADMIN or ROOT of this group; throws GroupForbiddenError otherwise.
    const userGroupRelation = await assertGroupManager(userId, groupId)

    const year = await getActiveSeasonYear()

    const [
      updatedBetGroup,
      effectiveDeadline,
      seasonClosedAt,
      settings,
      secondHalfSettings,
    ] = await prisma.$transaction(async (tx) => {
      const groupId = userGroupRelation.groupId
      // Without a season entry the effective deadline is the legacy one
      // (getGroupDeadline): the entry starts from it, never from the
      // requested value, so the lock below judges the real deadline.
      const legacy = await tx.betGroup.findUniqueOrThrow({
        where: { id: groupId },
        select: { deadlineAt: true },
      })
      const current = await ensureGroupSeason(
        groupId,
        year,
        legacy.deadlineAt,
        tx
      )

      // Extra rules are per season and only change until its deadline
      // (judged on the deadline stored BEFORE this edit, so extending it
      // in the same request cannot reopen a season already locked).
      let groupSeasonSettings = specialSettingsOf(current)
      if (special !== undefined) {
        const wanted = { ...groupSeasonSettings, ...special }
        const changed = (
          Object.keys(wanted) as (keyof SpecialRuleSettings)[]
        ).some((key) => wanted[key] !== groupSeasonSettings[key])
        if (changed) {
          if (current.closedAt || current.deadlineAt.getTime() <= Date.now()) {
            throw new SpecialRulesLockedError()
          }
          groupSeasonSettings = specialSettingsOf(
            await tx.groupSeason.update({
              where: { id: current.id },
              data: specialColumnsOf(wanted),
            })
          )
        }
      }
      // Once the deadline has passed (or the season is closed) everybody's
      // bets are visible, so the deadline is history: it can no longer
      // move, otherwise members could rewrite bets after seeing the
      // others'. The other fields still save; resending the same deadline
      // (the edit form always sends it) is fine.
      const deadlineLocked =
        current.closedAt !== null || current.deadlineAt.getTime() <= Date.now()
      const deadlineChanged =
        Math.abs(deadlineAt.getTime() - current.deadlineAt.getTime()) >
        DEADLINE_TOLERANCE_MS
      if (deadlineLocked && deadlineChanged && current.closedAt === null) {
        throw new GroupDeadlineLockedError()
      }

      // Single deadline write path: GroupSeason (source of truth) plus
      // the legacy BetGroup mirror, in this same transaction.
      const updatedSeason =
        !deadlineLocked && deadlineChanged
          ? await setGroupSeasonDeadline(groupId, year, deadlineAt, tx)
          : current

      // Second-half mini-bolão: configured AFTER the main deadline, so it
      // has its own lock (its own deadline, or the season being frozen).
      const secondHalfBefore = secondHalfSettingsOf(current)
      const secondHalfWanted = { ...secondHalfBefore, ...secondHalf }
      const now = new Date()
      let groupSeason = updatedSeason
      if (secondHalfSettingsChanged(secondHalfBefore, secondHalfWanted)) {
        const issue = checkSecondHalfSettings(
          {
            ...secondHalfBefore,
            mainDeadlineAt: updatedSeason.deadlineAt,
            closedAt: current.closedAt,
          },
          secondHalfWanted,
          year,
          now
        )
        if (issue) throw new SecondHalfSettingsError(issue)
        groupSeason = await tx.groupSeason.update({
          where: { id: current.id },
          data: {
            secondHalfEnabled: secondHalfWanted.enabled,
            secondHalfDeadlineAt: secondHalfWanted.deadlineAt,
          },
        })
      } else if (secondHalfWanted.enabled && deadlineChanged) {
        // The main deadline moved: the mini-bolão must still come after it.
        const issue = checkSecondHalfDeadline(
          secondHalfWanted.deadlineAt,
          updatedSeason.deadlineAt,
          year,
          now
        )
        if (issue === 'DEADLINE_BEFORE_MAIN') {
          throw new SecondHalfSettingsError(issue)
        }
      }

      const group = await tx.betGroup.update({
        where: { id: groupId },
        data: {
          name,
          challenge,
          isPrivate,
          allowPublicViewing,
          updatedAt: new Date(),
        },
      })

      return [
        group,
        groupSeason.deadlineAt,
        groupSeason.closedAt,
        groupSeasonSettings,
        secondHalfSettingsOf(groupSeason),
      ] as const
    })

    return {
      groupId: updatedBetGroup.id,
      name: updatedBetGroup.name,
      challenge: updatedBetGroup.challenge,
      isPrivate: updatedBetGroup.isPrivate,
      deadlineAt: effectiveDeadline,
      allowPublicViewing: updatedBetGroup.allowPublicViewing,
      ...specialFieldsOf(settings),
      ...secondHalfFieldsOf(secondHalfSettings),
      userId: userGroupRelation.userId,
      roleGroupId: userGroupRelation.roleGroupId,
      requestStatusId: userGroupRelation.requestStatusId,
      isOwner: await isGroupOwner(userId, groupId),
      seasonClosedAt,
    }
  } catch (error) {
    console.error('Update group error:', error)
    throw error
  }
}

/**
 * Closes the group's bets for the active season right now: its deadline
 * becomes `now`, which every bet write already checks. This is final: bets
 * are revealed at the deadline, so it can no longer be moved (see
 * updateBetGroup). Any ADMIN/ROOT of the group may do it.
 */
export const closeGroupBets = async (
  userId: string,
  groupId: string
): Promise<UserBetGroup> => {
  try {
    const relation = await assertGroupManager(userId, groupId)

    const season = await getActiveSeason()
    if (
      !season ||
      season.status === 'FINISHED' ||
      season.status === 'UPCOMING'
    ) {
      throw new SeasonClosedError(
        season?.year ?? new Date().getFullYear(),
        season?.status ?? 'NOT_CONFIGURED'
      )
    }

    const year = season.year
    const now = new Date()

    const group = await prisma.$transaction(async (tx) => {
      const [existing, legacy] = await Promise.all([
        tx.groupSeason.findUnique({
          where: { groupId_year: { groupId, year } },
        }),
        tx.betGroup.findUniqueOrThrow({ where: { id: groupId } }),
      ])

      // Groups without a season entry yet still use the legacy deadline.
      const currentDeadline = existing?.deadlineAt ?? legacy.deadlineAt
      if (
        existing?.closedAt != null ||
        currentDeadline.getTime() <= now.getTime()
      ) {
        throw new GroupBetsClosedError()
      }

      // Creates the entry if missing, sets it and mirrors the legacy column.
      await setGroupSeasonDeadline(groupId, year, now, tx)

      return { ...legacy, deadlineAt: now }
    })

    return {
      groupId: group.id,
      name: group.name,
      challenge: group.challenge,
      isPrivate: group.isPrivate,
      deadlineAt: now,
      allowPublicViewing: group.allowPublicViewing,
      userId: relation.userId,
      roleGroupId: relation.roleGroupId,
      requestStatusId: relation.requestStatusId,
      isOwner: await isGroupOwner(userId, groupId),
    }
  } catch (error) {
    console.error('Close group bets error:', error)
    throw error
  }
}

/**
 * Promotes an approved member to ADMIN or demotes an admin back to USER.
 * Only the group owner may do it; the creator and ROOT memberships are
 * never changed here, and nobody changes their own role.
 */
export const setGroupAdmin = async (
  ownerId: string,
  targetUserId: string,
  groupId: string,
  isAdmin: boolean
): Promise<CurrentRequestBetGroup> => {
  try {
    await assertGroupOwner(ownerId, groupId)

    if (ownerId === targetUserId) {
      throw new GroupForbiddenError('Você não pode alterar o seu próprio papel')
    }

    const [group, target, role] = await Promise.all([
      prisma.betGroup.findUniqueOrThrow({
        where: { id: groupId },
        select: { createdById: true },
      }),
      prisma.userBetGroup.findUnique({
        where: { groupId_userId: { groupId, userId: targetUserId } },
        include: { roleGroup: true, requestStatus: true },
      }),
      prisma.roleGroup.findFirstOrThrow({
        where: { name: isAdmin ? 'ADMIN' : 'USER' },
      }),
    ])

    if (!target) {
      throw new GroupForbiddenError('Usuário não participa deste grupo')
    }
    if (group.createdById === targetUserId) {
      throw new GroupForbiddenError('O criador do grupo é sempre administrador')
    }
    if (target.roleGroup.name.toUpperCase() === 'ROOT') {
      throw new GroupForbiddenError('O papel ROOT não pode ser alterado aqui')
    }
    if (target.requestStatus.status !== RequestStatusEnum.approved) {
      throw new GroupForbiddenError(
        'Apenas participantes aprovados podem ser administradores'
      )
    }

    const updated = await prisma.userBetGroup.update({
      where: { groupId_userId: { groupId, userId: targetUserId } },
      data: { roleGroupId: role.id },
      include: { user: { select: { name: true, email: true } } },
    })

    return {
      groupId: updated.groupId,
      userId: updated.userId,
      username: updated.user.name,
      email: updated.user.email,
      requestStatusId: updated.requestStatusId,
      requestStatusDescription: target.requestStatus
        .status as RequestStatusEnum,
      createdAt: updated.createdAt,
      role: role.name.toUpperCase(),
      isCreator: false,
    }
  } catch (error) {
    console.error('Set group admin error:', error)
    throw error
  }
}

export const createNewBetGroup = async (
  userId: string,
  name: string,
  challenge: string | null | undefined,
  isPrivate: boolean,
  deadlineAt: Date,
  allowPublicViewing: boolean,
  rules: string[],
  special: SpecialRuleSettings = NO_SPECIAL_RULES
) => {
  try {
    // Lookups first, outside the transaction (read-only, no lock needed).
    const [adminRole, approvedRequestStatus, year] = await Promise.all([
      prisma.roleGroup.findFirstOrThrow({ where: { name: 'ADMIN' } }),
      prisma.requestStatus.findFirstOrThrow({ where: { status: 'APPROVED' } }),
      getActiveSeasonYear(),
    ])
    // Same policy as setGroupRules: only active rules, and the default
    // rules are always included (a group without rules scores nobody).
    const requested = Array.from(new Set(rules))
    const [validRules, defaultRules] = await Promise.all([
      prisma.scoringRule.findMany({
        where: { id: { in: requested }, isActive: true },
        select: { id: true },
      }),
      prisma.scoringRule.findMany({
        where: { isDefault: true, isActive: true },
        select: { id: true },
      }),
    ])
    if (validRules.length !== requested.length) {
      throw new InvalidGroupRulesError(
        'Uma ou mais regras não existem mais. Recarregue a página.'
      )
    }
    const ruleIds = Array.from(
      new Set([...validRules, ...defaultRules].map((rule) => rule.id))
    )
    if (ruleIds.length === 0) {
      throw new InvalidGroupRulesError('Selecione pelo menos uma regra.')
    }

    // All or nothing: a failure never leaves a group without its owner,
    // its rules or its season entry.
    const { newGroup, userBetGroup } = await prisma.$transaction(async (tx) => {
      // The legacy column starts equal to the season deadline below.
      const newGroup = await tx.betGroup.create({
        data: {
          name,
          challenge,
          isPrivate,
          deadlineAt,
          allowPublicViewing,
          createdById: userId,
        },
      })

      if (ruleIds.length > 0) {
        await tx.scoringRuleBetGroup.createMany({
          data: ruleIds.map((ruleId) => ({ ruleId, groupId: newGroup.id })),
        })
      }

      // Rules are linked first so the snapshot captures them.
      await ensureGroupSeason(newGroup.id, year, deadlineAt, tx, special)

      const userBetGroup = await tx.userBetGroup.create({
        data: {
          groupId: newGroup.id,
          userId,
          requestStatusId: approvedRequestStatus.id,
          roleGroupId: adminRole.id,
        },
      })

      return { newGroup, userBetGroup }
    })

    return {
      groupId: newGroup.id,
      name: newGroup.name,
      challenge: newGroup.challenge,
      isPrivate: newGroup.isPrivate,
      deadlineAt: newGroup.deadlineAt,
      allowPublicViewing: newGroup.allowPublicViewing,
      ...specialFieldsOf(special),
      ...secondHalfFieldsOf(secondHalfSettingsOf(null)),
      userId: userBetGroup.userId,
      roleGroupId: userBetGroup.roleGroupId,
      requestStatusId: userBetGroup.requestStatusId,
      isOwner: true,
    }
  } catch (error) {
    console.error('Create group error:', error)
    throw error
  }
}

/** Thrown when the typed confirmation does not match the group's name. */
export class GroupNameMismatchError extends Error {
  constructor() {
    super('The confirmation does not match the group name')
    this.name = 'GroupNameMismatchError'
  }
}

/** Thrown when the owner leaves a group with nobody to hand it to. */
export class NoSuccessorError extends Error {
  constructor() {
    super('No other approved member to take the group over')
    this.name = 'NoSuccessorError'
  }
}

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR')

/**
 * Deletes the group with every season's bets and history (cascade). Only
 * the owner, and only after typing the group's name: it used to happen
 * on a plain "leave" click.
 */
export const deleteBetGroup = async (
  userId: string,
  groupId: string,
  confirmName: string
) => {
  try {
    await assertGroupOwner(userId, groupId)

    const group = await prisma.betGroup.findUniqueOrThrow({
      where: { id: groupId },
      select: { name: true },
    })
    if (!sameName(group.name, confirmName)) throw new GroupNameMismatchError()

    await prisma.betGroup.delete({
      where: {
        id: groupId,
      },
    })
  } catch (error) {
    console.error('Delete group error:', error)
    throw error
  }
}

/**
 * The user leaves the group. The owner hands it over first: to the oldest
 * other approved admin, else the oldest approved member, who becomes
 * ADMIN and owner. With nobody to hand it to, the owner must delete it.
 */
export const leaveBetGroup = async (userId: string, groupId: string) => {
  if (!(await isGroupOwner(userId, groupId))) {
    return unfollowBetGroup(userId, groupId)
  }

  const adminRole = await prisma.roleGroup.findFirstOrThrow({
    where: { name: 'ADMIN' },
  })

  return prisma.$transaction(async (tx) => {
    const candidates = await tx.userBetGroup.findMany({
      where: {
        groupId,
        userId: { not: userId },
        requestStatus: { status: 'APPROVED' },
      },
      include: { roleGroup: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    })
    const successor =
      candidates.find((member) => isManagerRole(member.roleGroup.name)) ??
      candidates[0]
    if (!successor) throw new NoSuccessorError()

    if (!isManagerRole(successor.roleGroup.name)) {
      await tx.userBetGroup.update({
        where: { groupId_userId: { groupId, userId: successor.userId } },
        data: { roleGroupId: adminRole.id },
      })
    }
    await tx.betGroup.update({
      where: { id: groupId },
      data: { createdById: successor.userId },
    })
    await tx.userBetGroup.delete({
      where: { groupId_userId: { groupId, userId } },
    })
    return { newOwnerId: successor.userId }
  })
}

export const joinBetGroup = async (userId: string, groupId: string) => {
  try {
    const [group, userRole, pendingRequestStatus] = await Promise.all([
      prisma.betGroup.findFirstOrThrow({
        where: {
          id: groupId,
        },
      }),
      prisma.roleGroup.findFirstOrThrow({
        where: { name: 'USER' },
      }),
      prisma.requestStatus.findFirstOrThrow({
        where: { status: 'PENDING' },
      }),
    ])

    // Someone an administrator rejected cannot ask again (until an admin
    // unblocks them).
    const existing = await prisma.userBetGroup.findUnique({
      where: { groupId_userId: { groupId: group.id, userId } },
      include: { requestStatus: true },
    })
    if (existing?.requestStatus.status === 'REJECTED') {
      throw new MembershipRejectedError()
    }

    // A double click sends two requests: the second one finds the row the
    // first created (unique groupId+userId) and returns it instead of a 500.
    const createJoinRequest = async () => {
      try {
        return await prisma.userBetGroup.create({
          data: {
            groupId: group.id,
            userId,
            requestStatusId: pendingRequestStatus.id,
            roleGroupId: userRole.id,
          },
        })
      } catch (error) {
        if (!isUniqueViolation(error)) throw error
        return prisma.userBetGroup.findUniqueOrThrow({
          where: { groupId_userId: { groupId: group.id, userId } },
        })
      }
    }
    const userBetGroup = existing ?? (await createJoinRequest())

    return {
      groupId: group.id,
      name: group.name,
      challenge: group.challenge,
      isPrivate: group.isPrivate,
      allowPublicViewing: group.allowPublicViewing,
      userId: userBetGroup.userId,
      roleGroupId: userBetGroup.roleGroupId,
      requestStatusId: userBetGroup.requestStatusId,
      isOwner: false,
    }
  } catch (error) {
    console.error('Joining group error:', error)
    throw error
  }
}

/**
 * The user leaves the group. A rejection is kept (deleting it would let
 * them ask again or come back through the invite link).
 */
export const unfollowBetGroup = async (userId: string, groupId: string) => {
  try {
    await prisma.userBetGroup.deleteMany({
      where: {
        userId,
        groupId,
        requestStatus: { status: { not: 'REJECTED' } },
      },
    })
  } catch (error) {
    console.error('Unfollowing group error:', error)
    throw error
  }
}

// ============================================================================
// INVITE LINKS
// ============================================================================

export class InviteNotFoundError extends Error {
  constructor() {
    super('Invite not found')
    this.name = 'InviteNotFoundError'
  }
}

/** An administrator rejected (or removed) this user from the group. */
export class MembershipRejectedError extends Error {
  constructor() {
    super('Membership was rejected by an administrator')
    this.name = 'MembershipRejectedError'
  }
}

export class InviteRejectedError extends Error {
  constructor() {
    super('Membership was rejected by an administrator')
    this.name = 'InviteRejectedError'
  }
}

/**
 * Invite code of a group, created on first use. Managers only. With
 * `rotate`, a new code replaces the old one (the old link stops working).
 */
export const getOrCreateInviteCode = async (
  userId: string,
  groupId: string,
  rotate = false
): Promise<string> => {
  await assertGroupManager(userId, groupId)

  const group = await prisma.betGroup.findUniqueOrThrow({
    where: { id: groupId },
    select: { inviteCode: true },
  })
  if (group.inviteCode && !rotate) return group.inviteCode

  const code = generateInviteCode()
  // Only fill when still empty (two managers clicking at once keep one code).
  const result = await prisma.betGroup.updateMany({
    where: rotate ? { id: groupId } : { id: groupId, inviteCode: null },
    data: { inviteCode: code },
  })
  if (result.count === 1) return code

  const current = await prisma.betGroup.findUniqueOrThrow({
    where: { id: groupId },
    select: { inviteCode: true },
  })
  return current.inviteCode ?? code
}

/** Public preview of an invite: only what the link card needs. */
export const getInvitePreview = async (code: string) => {
  if (!isValidInviteCode(code)) return null

  const group = await prisma.betGroup.findUnique({
    where: { inviteCode: code },
    select: {
      id: true,
      name: true,
      challenge: true,
      _count: {
        select: {
          userBetGroups: { where: { requestStatus: { status: 'APPROVED' } } },
        },
      },
    },
  })
  if (!group) return null

  return {
    groupId: group.id,
    name: group.name,
    challenge: group.challenge,
    members: group._count.userBetGroups,
  }
}

/**
 * Joins a group through its invite link. The link is the approval, so the
 * member is APPROVED right away (a pending request is upgraded). Someone an
 * administrator rejected is not let back in by the link.
 */
export const joinByInviteCode = async (userId: string, code: string) => {
  if (!isValidInviteCode(code)) throw new InviteNotFoundError()

  const [group, userRole, approved] = await Promise.all([
    prisma.betGroup.findUnique({
      where: { inviteCode: code },
      select: { id: true, name: true },
    }),
    prisma.roleGroup.findFirstOrThrow({ where: { name: 'USER' } }),
    prisma.requestStatus.findFirstOrThrow({ where: { status: 'APPROVED' } }),
  ])
  if (!group) throw new InviteNotFoundError()

  const existing = await prisma.userBetGroup.findUnique({
    where: { groupId_userId: { groupId: group.id, userId } },
    include: { requestStatus: true },
  })

  if (existing?.requestStatus.status === 'REJECTED') {
    throw new InviteRejectedError()
  }

  if (!existing) {
    try {
      await prisma.userBetGroup.create({
        data: {
          groupId: group.id,
          userId,
          requestStatusId: approved.id,
          roleGroupId: userRole.id,
        },
      })
    } catch (error) {
      // Double click: the other request already joined.
      if (!isUniqueViolation(error)) throw error
    }
  } else if (existing.requestStatus.status === 'PENDING') {
    await prisma.userBetGroup.update({
      where: { groupId_userId: { groupId: group.id, userId } },
      data: { requestStatusId: approved.id },
    })
  }

  return { groupId: group.id, name: group.name }
}
