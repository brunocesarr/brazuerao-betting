import { assertGroupManager } from '@/lib/group-roles'
import { prisma } from '@/lib/prisma'
import { getActiveSeason } from '@/lib/season'
import {
  isTableComplete,
  missingMatchesTolerance,
} from '@/lib/season-lifecycle'
import { getLiveStandings } from '@/lib/standings'
import { computeLeaderboard } from '@/repositories/brazuerao.repository'
import { ensureGroupSeason } from '@/repositories/group-season.repository'
import { TeamPositionAPIResponse } from '@/types/api'
import { Prisma } from '@prisma/client'

/**
 * Manual finalization of ONE group's season ("finalizar o bolão do ano").
 *
 * Freezes the group's ranking for the active season against the current
 * league table: closes the group's bets, writes GroupSeasonResult and marks
 * the GroupSeason closed (closedAt/closedById/finalStandings). From then on
 * the leaderboard and history read the frozen results. The league-wide
 * season close skips groups finalized here, unless it is forced.
 */

type Tx = Prisma.TransactionClient | typeof prisma

export type FinalizeErrorCode =
  'SEASON_NOT_STARTED' | 'ALREADY_FINALIZED' | 'NO_TABLE' | 'TABLE_INCOMPLETE'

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

const MAX_ATTEMPTS = 3
const TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 }

class StaleScoringError extends Error {}

const isRetryable = (error: unknown) =>
  error instanceof StaleScoringError ||
  (error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2034') // serialization failure / write conflict

/** Cheap fingerprint of everything this group's ranking depends on. */
async function groupFingerprint(
  groupId: string,
  year: number,
  client: Tx = prisma
) {
  const [bets, memberships] = await Promise.all([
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
  ])

  return JSON.stringify([
    bets._count._all,
    bets._max.updatedAt?.toISOString() ?? null,
    memberships._count._all,
    memberships._max.updatedAt?.toISOString() ?? null,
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

export async function finalizeGroupSeason(
  userId: string,
  groupId: string,
  { force = false }: { force?: boolean } = {}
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

  // 1) Close the group's bets first, so nobody changes a bet while scoring.
  const now = new Date()
  const deadlineAt = await prisma.$transaction(async (tx) => {
    const groupSeason = await ensureGroupSeason(groupId, year, now, tx)
    if (groupSeason.deadlineAt.getTime() <= now.getTime()) {
      return groupSeason.deadlineAt
    }
    await tx.groupSeason.update({
      where: { id: groupSeason.id },
      data: { deadlineAt: now },
    })
    // Legacy column kept in sync until it is retired.
    await tx.betGroup.update({
      where: { id: groupId },
      data: { deadlineAt: now },
    })
    return now
  })

  // 2) Score outside the transaction (heavy), then verify and write inside.
  for (let attempt = 1; ; attempt++) {
    const fingerprint = await groupFingerprint(groupId, year)
    const rows = await computeLeaderboard(groupId, year, table)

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

          if (!locked)
            throw new Error(`GroupSeason ${groupId}/${year} not found`)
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

      return {
        groupId,
        year,
        participants: rows.length,
        closedAt,
        deadlineAt,
        partialTable: !complete,
      }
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
