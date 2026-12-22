import { type AdminActionType } from '@/constants/admin-actions.constants'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { type Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'

export interface AdminActionInput {
  /** null = ADMIN_SECRET (no user) or the system. */
  actorId: string | null
  action: AdminActionType
  groupId?: string | null
  season?: number | null
  /** A user id: their current name is copied next to it. */
  targetUserId?: string | null
  /** Another target (rule, pick, team), with a readable name. */
  targetId?: string | null
  targetName?: string | null
  details?: Record<string, unknown> | null
}

/**
 * Appends to the admin log. Best-effort: it runs after the action already
 * succeeded, so a failure here is logged and never undoes or fails it.
 */
export async function recordAdminAction(
  input: AdminActionInput
): Promise<void> {
  try {
    const ids = [input.actorId, input.targetUserId].filter(
      (id): id is string => !!id
    )
    const users =
      ids.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: ids } },
            select: { id: true, name: true },
          })
        : []
    const nameOf = (id: string | null | undefined) =>
      id ? (users.find((user) => user.id === id)?.name ?? null) : null

    await prisma.adminAction.create({
      data: {
        actorId: input.actorId,
        actorName: nameOf(input.actorId),
        action: input.action,
        groupId: input.groupId ?? null,
        season: input.season ?? null,
        targetId: input.targetUserId ?? input.targetId ?? null,
        targetName: input.targetUserId
          ? nameOf(input.targetUserId)
          : (input.targetName ?? null),
        details: (input.details ?? undefined) as
          Prisma.InputJsonValue | undefined,
      },
    })
  } catch (error) {
    console.error('[admin-audit] failed to record', input.action, error)
  }
}

/**
 * Who called a site-admin endpoint (already authorized by
 * rejectUnlessAdmin): the signed-in user, or null for ADMIN_SECRET.
 */
export async function adminActorOf(): Promise<string | null> {
  try {
    const session = await getServerSession(authOptions)
    return session?.user?.id ?? null
  } catch {
    return null
  }
}

/** Member decision -> log action, from the request status name. */
export async function memberStatusAction(
  statusId: string
): Promise<AdminActionType> {
  const status = await prisma.requestStatus.findUnique({
    where: { id: statusId },
    select: { status: true },
  })
  if (status?.status === 'APPROVED') return 'MEMBER_APPROVED'
  if (status?.status === 'REJECTED') return 'MEMBER_REJECTED'
  return 'MEMBER_PENDING'
}

export interface AdminActionEntry {
  id: string
  action: string
  actorName: string | null
  targetName: string | null
  season: number | null
  details: unknown
  createdAt: string
}

/** Latest entries of a group's log, newest first. */
export async function listGroupAdminActions(
  groupId: string,
  { limit = 50, before }: { limit?: number; before?: Date } = {}
): Promise<AdminActionEntry[]> {
  const rows = await prisma.adminAction.findMany({
    where: { groupId, ...(before ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 100),
  })
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    actorName: row.actorName,
    targetName: row.targetName,
    season: row.season,
    details: row.details,
    createdAt: row.createdAt.toISOString(),
  }))
}

/** Latest site-wide entries (seasons, teams, global rules), newest first. */
export async function listSiteAdminActions(limit = 50) {
  const rows = await prisma.adminAction.findMany({
    where: { groupId: null },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 100),
  })
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    actorName: row.actorName ?? (row.actorId ? null : 'ADMIN_SECRET'),
    targetName: row.targetName,
    season: row.season,
    details: row.details,
    createdAt: row.createdAt.toISOString(),
  }))
}

/** Group settings an admin can change, as plain JSON values. */
export type GroupSettingsSnapshot = Record<
  string,
  string | number | boolean | null
>

const iso = (value: Date | string | null | undefined) =>
  value ? new Date(value).toISOString() : null

/** Fields of a group (and its active season) shown in the settings log. */
export function settingsSnapshotOf(group: {
  name: string
  challenge?: string | null
  isPrivate: boolean
  allowPublicViewing: boolean
  deadlineAt: Date | string
  bonusRuleEnabled?: boolean
  kamikazeRuleEnabled?: boolean
  bonusPoints?: number | null
  kamikazeMultiplier?: number
  kamikazePenalty?: number | null
  secondHalfEnabled?: boolean
  secondHalfDeadlineAt?: Date | string | null
}): GroupSettingsSnapshot {
  return {
    name: group.name,
    challenge: group.challenge ?? null,
    isPrivate: group.isPrivate,
    allowPublicViewing: group.allowPublicViewing,
    deadlineAt: iso(group.deadlineAt),
    bonusRuleEnabled: group.bonusRuleEnabled ?? false,
    kamikazeRuleEnabled: group.kamikazeRuleEnabled ?? false,
    bonusPoints: group.bonusPoints ?? null,
    kamikazeMultiplier: group.kamikazeMultiplier ?? 3,
    kamikazePenalty: group.kamikazePenalty ?? null,
    secondHalfEnabled: group.secondHalfEnabled ?? false,
    secondHalfDeadlineAt: iso(group.secondHalfDeadlineAt),
  }
}

/** Reads the current settings of a group for `year`, before an edit. */
export async function readGroupSettings(
  groupId: string,
  year: number
): Promise<GroupSettingsSnapshot | null> {
  try {
    const [group, groupSeason] = await Promise.all([
      prisma.betGroup.findUnique({ where: { id: groupId } }),
      prisma.groupSeason.findUnique({
        where: { groupId_year: { groupId, year } },
      }),
    ])
    if (!group) return null
    return settingsSnapshotOf({
      ...group,
      deadlineAt: groupSeason?.deadlineAt ?? group.deadlineAt,
      bonusRuleEnabled: groupSeason?.bonusRuleEnabled,
      kamikazeRuleEnabled: groupSeason?.kamikazeRuleEnabled,
      bonusPoints: groupSeason?.bonusPoints,
      kamikazeMultiplier: groupSeason?.kamikazeMultiplier,
      kamikazePenalty: groupSeason?.kamikazePenalty,
      secondHalfEnabled: groupSeason?.secondHalfEnabled,
      secondHalfDeadlineAt: groupSeason?.secondHalfDeadlineAt,
    })
  } catch (error) {
    console.error('[admin-audit] could not read group settings', error)
    return null
  }
}

/** Only what changed: { field: { from, to } }. */
export function diffSettings(
  before: GroupSettingsSnapshot,
  after: GroupSettingsSnapshot
) {
  const changes: Record<string, { from: unknown; to: unknown }> = {}
  for (const key of Object.keys(after)) {
    if (before[key] !== after[key]) {
      changes[key] = { from: before[key] ?? null, to: after[key] }
    }
  }
  return changes
}
