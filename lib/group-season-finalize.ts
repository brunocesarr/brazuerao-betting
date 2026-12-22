import { findUnknownBetTeams } from '@/lib/bet-team-guard'
import { assertGroupManager, isGroupOwner } from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import { getActiveSeason } from '@/lib/season'
import {
  isTableComplete,
  missingMatchesTolerance,
} from '@/lib/season-lifecycle'
import { getLiveStandings } from '@/lib/standings'
import { computeLeaderboard } from '@/repositories/brazuerao.repository'
import {
  ensureGroupSeason,
  setGroupSeasonDeadline,
} from '@/repositories/group-season.repository'
import { type TeamPositionAPIResponse } from '@/types/api'
import { summarizeUnknownTeams } from '@/utils/bet-teams.utils'
import { Prisma } from '@prisma/client'

/**
 * Manual finalization of ONE group's season ("finalizar o bolão do ano").
 *
 * Freezes the group's ranking for the active season against the current
 * league table: closes the group's bets, writes GroupSeasonResult and marks
 * the GroupSeason closed (closedAt/closedById/finalStandings). From then on
 * the leaderboard and history read the frozen results. The league-wide
 * season close skips groups finalized here, unless it is forced.
 *
 * Two phases: (1) close bets so nothing changes while scoring, (2) check
 * team names, score and freeze. If phase 2 fails for good, phase 1 is
 * undone (the previous deadline is restored) unless someone else finalized
 * the group or changed its deadline in the meantime.
 *
 * Deadlines are only written through `setGroupSeasonDeadline`, which updates
 * GroupSeason (source of truth) and mirrors the legacy BetGroup column in
 * the same transaction. This module only handles the ACTIVE season, so the
 * legacy mirror is always wanted here.
 */

type Tx = Prisma.TransactionClient | typeof prisma

export type FinalizeErrorCode =
  | 'SEASON_NOT_STARTED'
  | 'ALREADY_FINALIZED'
  | 'NO_TABLE'
  | 'TABLE_INCOMPLETE'
  | 'UNKNOWN_TEAMS'
  | 'OWNER_ONLY'

/** Expected business errors; the route maps them to 409 with `code`. */
export class GroupSeasonFinalizeError extends Error {
  readonly code: FinalizeErrorCode
  readonly details: Record<string, unknown>

  constructor(
    code: FinalizeErrorCode,
    message: string,
    details: Record<string, unknown> = {}
  ) {
    super(message)
    this.name = 'GroupSeasonFinalizeError'
    this.code = code
    this.details = details
  }
}

export interface FinalizeGroupSeasonResult {
  groupId: string
  year: number
  participants: number
  closedAt: Date
  deadlineAt: Date
  /** True when finalized with a table that was not complete yet. */
  partialTable: boolean
}

export interface FinalizeGroupSeasonOptions {
  /** Finalize with a table that is not complete yet. */
  force?: boolean
  /**
   * Freeze even if some members' bets have team names outside the table
   * (they score zero for those teams). Off by default.
   */
  allowUnknownTeams?: boolean
}

const MAX_ATTEMPTS = 3
const TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 }
const MAX_LISTED_UNKNOWN_NAMES = 5

class StaleScoringError extends Error {}

const isRetryable = (error: unknown) =>
  error instanceof StaleScoringError ||
  (error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2034') // serialization failure / write conflict

const isAlreadyFinalized = (error: unknown) =>
  error instanceof GroupSeasonFinalizeError &&
  error.code === 'ALREADY_FINALIZED'

/** Cheap fingerprint of everything this group's ranking depends on. */
async function groupFingerprint(
  groupId: string,
  year: number,
  client: Tx = prisma
) {
  const [bets, memberships, specialPicks, groupSeason] = await Promise.all([
    client.bet.aggregate({
      where: { groupId, season: year },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    client.userBetGroup.aggregate({
      where: { groupId },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    // Extra picks (and bonus denials, which touch updatedAt) change scores.
    client.betSpecialPick.aggregate({
      where: { groupId, season: year },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    // Its updatedAt moves when the extra rules are switched on or off.
    client.groupSeason.findUnique({
      where: { groupId_year: { groupId, year } },
      select: { updatedAt: true },
    }),
  ])

  return JSON.stringify([
    bets._count._all,
    bets._max.updatedAt?.toISOString() ?? null,
    memberships._count._all,
    memberships._max.updatedAt?.toISOString() ?? null,
    specialPicks._count._all,
    specialPicks._max.updatedAt?.toISOString() ?? null,
    groupSeason?.updatedAt?.toISOString() ?? null,
  ])
}

/** Matches still to be played for a complete double round-robin. */
const missingMatchesCount = (table: TeamPositionAPIResponse[]) => {
  const rounds = 2 * (table.length - 1)
  const missingTeamGames = table.reduce(
    (sum, team) => sum + Math.max(0, rounds - team.played),
    0
  )
  // Every missing match is missing for two teams.
  return Math.ceil(missingTeamGames / 2)
}

const alreadyFinalized = (year: number) =>
  new GroupSeasonFinalizeError(
    'ALREADY_FINALIZED',
    `O bolão ${year} deste grupo já foi finalizado.`
  )

/**
 * Phase 1: closes the group's bets at `now`. Returns the deadline in force
 * before, so it can be restored if phase 2 fails (null when bets were
 * already closed and nothing was changed).
 */
async function closeBetsNow(
  groupId: string,
  year: number,
  now: Date
): Promise<{ deadlineAt: Date; previousDeadline: Date | null }> {
  return prisma.$transaction(async (tx) => {
    const [existing, legacy] = await Promise.all([
      tx.groupSeason.findUnique({
        where: { groupId_year: { groupId, year } },
        select: { deadlineAt: true },
      }),
      tx.betGroup.findUniqueOrThrow({
        where: { id: groupId },
        select: { deadlineAt: true },
      }),
    ])
    // Groups without a season entry yet still use the legacy deadline.
    const currentDeadline = existing?.deadlineAt ?? legacy.deadlineAt
    const groupSeason = await ensureGroupSeason(
      groupId,
      year,
      currentDeadline,
      tx
    )

    if (groupSeason.deadlineAt.getTime() <= now.getTime()) {
      return { deadlineAt: groupSeason.deadlineAt, previousDeadline: null }
    }

    // Single write path: GroupSeason + legacy mirror, same transaction.
    await setGroupSeasonDeadline(groupId, year, now, tx)

    return { deadlineAt: now, previousDeadline: groupSeason.deadlineAt }
  })
}

/**
 * Undoes phase 1. Only when the row is still exactly as phase 1 left it:
 * not finalized and with the deadline we set (an admin may have edited it).
 */
async function reopenBets(
  groupId: string,
  year: number,
  closedAt: Date,
  previousDeadline: Date
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // Row lock: no concurrent edit can slip in between check and write.
    const [row] = await tx.$queryRaw<
      { id: string; closedAt: Date | null; deadlineAt: Date }[]
    >`SELECT "id", "closedAt", "deadlineAt" FROM "GroupSeason" WHERE "groupId" = ${groupId} AND "year" = ${year} FOR UPDATE`

    if (
      !row ||
      row.closedAt ||
      new Date(row.deadlineAt).getTime() !== closedAt.getTime()
    ) {
      return false
    }

    // Single write path: GroupSeason + legacy mirror, same transaction.
    await setGroupSeasonDeadline(groupId, year, previousDeadline, tx)
    return true
  }, TX_OPTIONS)
}

/**
 * Team-name guard for this group. Runs after phase 1 (bets are closed, so
 * nothing changes under it); a failure here reopens the bets.
 */
async function assertGroupBetTeamsKnown(
  groupId: string,
  year: number,
  table: TeamPositionAPIResponse[]
) {
  const problems = await findUnknownBetTeams(year, table, { groupId })
  if (problems.length === 0) return

  const names = summarizeUnknownTeams(problems)
  const listed = names
    .slice(0, MAX_LISTED_UNKNOWN_NAMES)
    .map((name) => `"${name}"`)
    .join(', ')

  throw new GroupSeasonFinalizeError(
    'UNKNOWN_TEAMS',
    `${problems.length} palpite(s) deste grupo têm time(s) que não estão na ` +
      `tabela do Brasileirão ${year}: ${listed}` +
      `${names.length > MAX_LISTED_UNKNOWN_NAMES ? ', …' : ''}. ` +
      'Esses times pontuariam zero. Avise o administrador do site antes de finalizar.',
    { bets: problems.length, teams: names }
  )
}

/** Phase 2: score outside the transaction (heavy), verify and write inside. */
async function scoreAndFreeze(
  userId: string,
  groupId: string,
  year: number,
  table: TeamPositionAPIResponse[]
): Promise<{ participants: number; closedAt: Date }> {
  for (let attempt = 1; ; attempt++) {
    const fingerprint = await groupFingerprint(groupId, year)
    const rows = await computeLeaderboard(groupId, year, table, {
      includeSpecial: true,
    })

    try {
      const closedAt = new Date()
      await prisma.$transaction(
        async (tx) => {
          // Serialize with the league-wide close (it locks the Season row
          // FOR UPDATE) and with concurrent finalizations of this group.
          await tx.$queryRaw`SELECT "year" FROM "Season" WHERE "year" = ${year} FOR SHARE`
          const [locked] = await tx.$queryRaw<
            { id: string; closedAt: Date | null }[]
          >`SELECT "id", "closedAt" FROM "GroupSeason" WHERE "groupId" = ${groupId} AND "year" = ${year} FOR UPDATE`

          if (!locked) {
            throw new Error(`GroupSeason ${groupId}/${year} not found`)
          }
          if (locked.closedAt) throw alreadyFinalized(year)

          const current = await tx.season.findUniqueOrThrow({
            where: { year },
            select: { status: true },
          })
          if (current.status === 'FINISHED') throw alreadyFinalized(year)

          if ((await groupFingerprint(groupId, year, tx)) !== fingerprint) {
            throw new StaleScoringError()
          }

          await tx.groupSeasonResult.deleteMany({
            where: { groupSeasonId: locked.id },
          })
          if (rows.length > 0) {
            await tx.groupSeasonResult.createMany({
              data: rows.map((row, index) => ({
                groupSeasonId: locked.id,
                userId: row.userId,
                username: row.username,
                position: row.position,
                sortOrder: index,
                totalScore: row.totalScore,
                score: row.score,
                predictions: row.predictions,
              })),
            })
          }
          await tx.groupSeason.update({
            where: { id: locked.id },
            data: {
              closedAt,
              closedById: userId,
              finalStandings: table as unknown as Prisma.InputJsonValue,
            },
          })
        },
        {
          ...TX_OPTIONS,
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        }
      )

      return { participants: rows.length, closedAt }
    } catch (error) {
      if (isRetryable(error) && attempt < MAX_ATTEMPTS) {
        console.warn(
          `[group-season] finalize ${groupId}/${year}: data changed while scoring, retrying (${attempt})`
        )
        continue
      }
      throw error
    }
  }
}

export async function finalizeGroupSeason(
  userId: string,
  groupId: string,
  { force = false, allowUnknownTeams = false }: FinalizeGroupSeasonOptions = {}
): Promise<FinalizeGroupSeasonResult> {
  // ADMIN or ROOT of this group; throws GroupForbiddenError otherwise.
  await assertGroupManager(userId, groupId)

  const season = await getActiveSeason()
  if (!season || season.status === 'UPCOMING') {
    throw new GroupSeasonFinalizeError(
      'SEASON_NOT_STARTED',
      'A temporada atual ainda não começou.'
    )
  }
  const year = season.year
  if (season.status === 'FINISHED') {
    throw new GroupSeasonFinalizeError(
      'ALREADY_FINALIZED',
      `A temporada ${year} já foi encerrada e o ranking final já está salvo.`
    )
  }

  const existing = await prisma.groupSeason.findUnique({
    where: { groupId_year: { groupId, year } },
    select: { closedAt: true },
  })
  if (existing?.closedAt) throw alreadyFinalized(year)

  // Empty while the source still shows the previous season's table.
  const table = await getLiveStandings(year, { fresh: true })
  if (table.length === 0) {
    throw new GroupSeasonFinalizeError(
      'NO_TABLE',
      `A tabela do Brasileirão ${year} ainda não está disponível.`
    )
  }

  const complete = isTableComplete(
    table,
    missingMatchesTolerance(year, new Date())
  )
  if (!complete && !force) {
    const missingMatches = missingMatchesCount(table)
    throw new GroupSeasonFinalizeError(
      'TABLE_INCOMPLETE',
      `O Brasileirão ${year} ainda não terminou (falta(m) ${missingMatches} jogo(s)).`,
      { missingMatches }
    )
  }
  // Freezing the ranking before the league ends cannot be undone: an admin
  // leading the ranking could lock in the win. Only the owner decides it.
  if (!complete && !(await isGroupOwner(userId, groupId))) {
    throw new GroupSeasonFinalizeError(
      'OWNER_ONLY',
      `Só o criador do grupo pode finalizar o bolão antes do fim do Brasileirão ${year}.`
    )
  }

  // 1) Close the group's bets first, so nobody changes a bet while scoring.
  const now = new Date()
  const { deadlineAt, previousDeadline } = await closeBetsNow(
    groupId,
    year,
    now
  )

  // 2) Check names, score and freeze; undo step 1 if this fails for good.
  try {
    if (!allowUnknownTeams) {
      await assertGroupBetTeamsKnown(groupId, year, table)
    }

    const { participants, closedAt } = await scoreAndFreeze(
      userId,
      groupId,
      year,
      table
    )
    return {
      groupId,
      year,
      participants,
      closedAt,
      deadlineAt,
      partialTable: !complete,
    }
  } catch (error) {
    if (previousDeadline && !isAlreadyFinalized(error)) {
      try {
        if (await reopenBets(groupId, year, now, previousDeadline)) {
          console.warn(
            `[group-season] finalize ${groupId}/${year} failed; bets reopened until ${previousDeadline.toISOString()}`
          )
        }
      } catch (restoreError) {
        console.error(
          `[group-season] finalize ${groupId}/${year} failed and bets could not be reopened`,
          restoreError
        )
      }
    }
    throw error
  }
}
