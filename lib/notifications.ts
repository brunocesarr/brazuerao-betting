import { prisma } from '@/lib/prisma'
import { isPushConfigured, sendPushToUsers, type PushPayload } from '@/lib/push'
import { getActiveSeason } from '@/lib/season'
import { getStandings } from '@/lib/standings'
import { getLeaderboard } from '@/repositories/brazuerao.repository'
import { getDeadlinesByGroup } from '@/repositories/group-season.repository'
import type { TeamPositionAPIResponse } from '@/types/api'
import { normalizeTeamName } from '@/utils/team-name.utils'
import { type Prisma } from '@prisma/client'

/**
 * Daily push notifications, run by the season cron (/api/cron/season):
 * - deadline: a group's deadline closes within the next 24h;
 * - rank: the member went up in a group's ranking since the last run;
 * - kamikaze: the member's kamikaze team left the chosen position.
 *
 * Only members with at least one device subscribed are looked at. What was
 * last seen is kept in NotificationState, so each change is notified once
 * and the first run only records the starting point (no burst of
 * notifications on deploy).
 */

const HOUR_MS = 60 * 60 * 1000
/** The cron runs once a day: every deadline falls in exactly one window. */
export const DEADLINE_WINDOW_MS = 24 * HOUR_MS

export interface NotificationReport {
  skipped?: 'not-configured' | 'no-active-season'
  deadline: number
  rank: number
  kamikaze: number
  sent: number
  removed: number
  failed: number
  /** Stopped early to stay within the cron's time limit. */
  truncated: boolean
}

interface Message {
  userId: string
  payload: PushPayload
}

type StateKey = `${'rank' | 'deadline' | 'kamikaze'}:${string}:${number}`

const stateKey = (
  kind: 'rank' | 'deadline' | 'kamikaze',
  groupId: string,
  year: number
): StateKey => `${kind}:${groupId}:${year}`

const groupUrl = (groupId: string) =>
  `/leaderboard?groupId=${encodeURIComponent(groupId)}`

// ============================================================================
// MESSAGES (pure)
// ============================================================================

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

const formatDeadline = (deadline: Date) =>
  deadline.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

export function deadlineMessage(
  groupName: string,
  groupId: string,
  deadline: Date,
  now: Date,
  hasBet: boolean
): PushPayload {
  const hours = Math.max(
    1,
    Math.round((deadline.getTime() - now.getTime()) / HOUR_MS)
  )
  const when = `em ${plural(hours, 'hora', 'horas')} (${formatDeadline(deadline)})`
  return {
    title: `⏰ O prazo fecha ${when}`,
    body: hasBet
      ? `Bolão ${groupName}: ainda dá para ajustar sua aposta.`
      : `Bolão ${groupName}: você ainda não apostou. Depois do prazo não dá mais.`,
    url: '/betting',
    tag: `deadline-${groupId}`,
  }
}

/** Null when the member did not go up. */
export function rankMessage(
  groupName: string,
  groupId: string,
  previous: number,
  current: number
): PushPayload | null {
  if (current >= previous) return null
  const rose = previous - current
  return {
    title:
      current === 1
        ? `🏆 Você assumiu a liderança!`
        : `📈 Você subiu ${plural(rose, 'posição', 'posições')}!`,
    body:
      current === 1
        ? `Bolão ${groupName}: você está em 1º lugar.`
        : `Bolão ${groupName}: agora você está em ${current}º lugar (era ${previous}º).`,
    url: groupUrl(groupId),
    tag: `rank-${groupId}`,
  }
}

/** Where the picked team is now, and whether it is at the chosen spot. */
export function kamikazeStatus(
  pick: { team: string; position: number },
  table: TeamPositionAPIResponse[]
): { onTarget: boolean; currentPosition: number | null } {
  const key = normalizeTeamName(pick.team)
  const team = table.find((entry) => normalizeTeamName(entry.name) === key)
  const currentPosition = team?.position ?? null
  return { onTarget: currentPosition === pick.position, currentPosition }
}

export function kamikazeMessage(
  groupName: string,
  groupId: string,
  pick: { team: string; position: number },
  currentPosition: number | null
): PushPayload {
  const now = currentPosition ? ` (agora está em ${currentPosition}º)` : ''
  return {
    title: '💣 Seu Kamikaze está em risco',
    body: `Bolão ${groupName}: ${pick.team} saiu da ${pick.position}ª posição${now}. Se terminar assim, a aposta tira pontos.`,
    url: groupUrl(groupId),
    tag: `kamikaze-${groupId}`,
  }
}

// ============================================================================
// JOB
// ============================================================================

interface Group {
  id: string
  name: string
  deadline: Date
  kamikazeRuleEnabled: boolean
}

async function loadStates(userIds: string[], keys: string[]) {
  if (userIds.length === 0 || keys.length === 0) return new Map()
  const rows = await prisma.notificationState.findMany({
    where: { userId: { in: userIds }, key: { in: keys } },
  })
  return new Map(
    rows.map((row) => [`${row.userId}|${row.key}`, row.value as unknown])
  )
}

async function saveStates(
  changes: { userId: string; key: string; value: Prisma.InputJsonValue }[]
) {
  if (changes.length === 0) return
  await prisma.$transaction(
    changes.map(({ userId, key, value }) =>
      prisma.notificationState.upsert({
        where: { userId_key: { userId, key } },
        create: { userId, key, value },
        update: { value },
      })
    )
  )
}

export async function runNotificationJob(
  now = new Date(),
  { deadlineAt }: { deadlineAt?: number } = {}
): Promise<NotificationReport> {
  const report: NotificationReport = {
    deadline: 0,
    rank: 0,
    kamikaze: 0,
    sent: 0,
    removed: 0,
    failed: 0,
    truncated: false,
  }
  if (!isPushConfigured()) return { ...report, skipped: 'not-configured' }

  const outOfTime = () => deadlineAt !== undefined && Date.now() >= deadlineAt
  const season = await getActiveSeason()
  if (!season || season.status === 'UPCOMING' || season.status === 'FINISHED') {
    return { ...report, skipped: 'no-active-season' }
  }
  const year = season.year

  // Groups of the season still running, with members who can be notified.
  const groupSeasons = await prisma.groupSeason.findMany({
    where: {
      year,
      closedAt: null,
      group: {
        userBetGroups: {
          some: {
            requestStatus: { status: { not: 'REJECTED' } },
            user: { pushSubscriptions: { some: {} } },
          },
        },
      },
    },
    select: {
      groupId: true,
      kamikazeRuleEnabled: true,
      group: { select: { name: true } },
    },
  })
  if (groupSeasons.length === 0) return report

  const deadlines = await getDeadlinesByGroup(
    groupSeasons.map((groupSeason) => groupSeason.groupId),
    year
  )
  const groups: Group[] = groupSeasons.flatMap((groupSeason) => {
    const deadline = deadlines.get(groupSeason.groupId)
    if (!deadline) return []
    return [
      {
        id: groupSeason.groupId,
        name: groupSeason.group.name,
        deadline,
        kamikazeRuleEnabled: groupSeason.kamikazeRuleEnabled,
      },
    ]
  })

  const members = await prisma.userBetGroup.findMany({
    where: {
      groupId: { in: groups.map((group) => group.id) },
      requestStatus: { status: { not: 'REJECTED' } },
      user: { pushSubscriptions: { some: {} } },
    },
    select: {
      groupId: true,
      userId: true,
      requestStatus: { select: { status: true } },
    },
  })
  const membersOf = (groupId: string, approvedOnly: boolean) =>
    members.filter(
      (member) =>
        member.groupId === groupId &&
        (!approvedOnly || member.requestStatus.status === 'APPROVED')
    )

  const messages: Message[] = []
  const changes: {
    userId: string
    key: string
    value: Prisma.InputJsonValue
  }[] = []
  const userIds = [...new Set(members.map((member) => member.userId))]
  const states = await loadStates(
    userIds,
    groups.flatMap((group) => [
      stateKey('deadline', group.id, year),
      stateKey('rank', group.id, year),
      stateKey('kamikaze', group.id, year),
    ])
  )
  const stateOf = <T>(userId: string, key: string) =>
    states.get(`${userId}|${key}`) as T | undefined

  // 1) Deadline within 24h. Pending members may bet too (their bet counts
  //    once approved), so they are reminded as well.
  const closingSoon = groups.filter((group) => {
    const left = group.deadline.getTime() - now.getTime()
    return left > 0 && left <= DEADLINE_WINDOW_MS
  })
  if (closingSoon.length > 0) {
    const bets = await prisma.bet.findMany({
      where: {
        season: year,
        groupId: { in: closingSoon.map((group) => group.id) },
        userId: { in: userIds },
      },
      select: { userId: true, groupId: true },
    })
    const hasBet = new Set(bets.map((bet) => `${bet.userId}|${bet.groupId}`))

    for (const group of closingSoon) {
      const key = stateKey('deadline', group.id, year)
      const deadlineIso = group.deadline.toISOString()
      for (const { userId } of membersOf(group.id, false)) {
        const previous = stateOf<{ deadlineAt?: string }>(userId, key)
        // Already reminded of this deadline (a moved deadline is new).
        if (previous?.deadlineAt === deadlineIso) continue
        changes.push({ userId, key, value: { deadlineAt: deadlineIso } })
        messages.push({
          userId,
          payload: deadlineMessage(
            group.name,
            group.id,
            group.deadline,
            now,
            hasBet.has(`${userId}|${group.id}`)
          ),
        })
        report.deadline++
      }
    }
  }

  // 2) and 3) only once bets are revealed (deadline passed), against the
  // live table; skipped while the source has no table for the season.
  const revealed = groups.filter(
    (group) => group.deadline.getTime() <= now.getTime()
  )
  const table =
    revealed.length > 0 ? await getStandings(year).catch(() => []) : []

  if (table.length > 0) {
    // 2) Rank: compare with the position seen on the last run.
    for (const group of revealed) {
      if (outOfTime()) {
        report.truncated = true
        break
      }
      const subscribed = new Set(
        membersOf(group.id, true).map((member) => member.userId)
      )
      if (subscribed.size === 0) continue

      let leaderboard
      try {
        leaderboard = await getLeaderboard(group.id, year)
      } catch (error) {
        console.error(`[notifications] ranking of ${group.id} failed:`, error)
        continue
      }
      const key = stateKey('rank', group.id, year)
      for (const entry of leaderboard) {
        if (!subscribed.has(entry.userId)) continue
        const previous = stateOf<{ position?: number }>(entry.userId, key)
        if (previous?.position === entry.position) continue
        changes.push({
          userId: entry.userId,
          key,
          value: { position: entry.position },
        })
        // First time seen: just record the starting point.
        if (typeof previous?.position !== 'number') continue
        const payload = rankMessage(
          group.name,
          group.id,
          previous.position,
          entry.position
        )
        if (payload) {
          messages.push({ userId: entry.userId, payload })
          report.rank++
        }
      }
    }

    // 3) Kamikaze: notify when the team leaves the chosen position.
    const kamikazeGroups = revealed.filter((group) => group.kamikazeRuleEnabled)
    if (kamikazeGroups.length > 0 && !outOfTime()) {
      const picks = await prisma.betSpecialPick.findMany({
        where: {
          season: year,
          kind: 'KAMIKAZE',
          groupId: { in: kamikazeGroups.map((group) => group.id) },
          userId: { in: userIds },
        },
        select: { userId: true, groupId: true, team: true, position: true },
      })
      for (const pick of picks) {
        const group = kamikazeGroups.find((g) => g.id === pick.groupId)
        const approved = membersOf(pick.groupId, true).some(
          (member) => member.userId === pick.userId
        )
        if (!group || !approved) continue

        const key = stateKey('kamikaze', pick.groupId, year)
        const status = kamikazeStatus(pick, table)
        const previous = stateOf<{ onTarget?: boolean }>(pick.userId, key)
        if (previous?.onTarget === status.onTarget) continue
        changes.push({
          userId: pick.userId,
          key,
          value: { onTarget: status.onTarget },
        })
        if (previous?.onTarget === true && !status.onTarget) {
          messages.push({
            userId: pick.userId,
            payload: kamikazeMessage(
              group.name,
              group.id,
              pick,
              status.currentPosition
            ),
          })
          report.kamikaze++
        }
      }
    }
  }

  // State first: a crash while sending must not repeat notifications.
  await saveStates(changes)
  const sent = await sendPushToUsers(messages, { shouldStop: outOfTime })
  if (outOfTime()) report.truncated = true
  return { ...report, ...sent }
}
