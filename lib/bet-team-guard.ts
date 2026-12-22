import { prisma } from '@/lib/prisma'
import { ensureTeamAliases } from '@/lib/teams'
import {
  type BetWithUnknownTeams,
  findBetsWithUnknownTeams,
  summarizeUnknownTeams,
  teamNamesOf,
} from '@/utils/bet-teams.utils'
import { type Prisma } from '@prisma/client'

/**
 * Guard run before freezing a ranking (season close / group finalization).
 *
 * Bets store team NAMES. A name that matches no team of the final table
 * scores zero silently, and freezing the season would make that wrong
 * result permanent. This guard finds such bets so the close can stop and
 * someone can add an alias in utils/team-name.utils.ts first.
 *
 * Only bets that take part in a ranking are checked: group bets of the
 * season whose owner is an APPROVED member of that group.
 */

type Tx = Prisma.TransactionClient | typeof prisma

const MAX_LISTED_NAMES = 10

export class UnknownBetTeamsError extends Error {
  readonly year: number
  readonly problems: BetWithUnknownTeams[]
  readonly unknownNames: string[]

  constructor(year: number, problems: BetWithUnknownTeams[]) {
    const names = summarizeUnknownTeams(problems)
    const listed = names
      .slice(0, MAX_LISTED_NAMES)
      .map((name) => `"${name}"`)
      .join(', ')
    super(
      `${problems.length} aposta(s) de ${year} têm time(s) fora da tabela final: ` +
        `${listed}${names.length > MAX_LISTED_NAMES ? ', …' : ''}. ` +
        'Adicione o apelido em RAW_TEAM_ALIASES (utils/team-name.utils.ts) ' +
        'ou corrija as apostas antes de congelar o resultado.'
    )
    this.name = 'UnknownBetTeamsError'
    this.year = year
    this.problems = problems
    this.unknownNames = names
  }
}

export interface BetTeamCheckOptions {
  /** Only this group (manual group finalization). */
  groupId?: string
  /**
   * Also check groups whose admins already finalized the season by hand.
   * The league-wide close only re-scores them when forced.
   */
  includeManuallyClosed?: boolean
  client?: Tx
}

/** Ranked bets of `year` whose teams are not all in `table`. */
export async function findUnknownBetTeams(
  year: number,
  table: unknown,
  {
    groupId,
    includeManuallyClosed = true,
    client = prisma,
  }: BetTeamCheckOptions = {}
): Promise<BetWithUnknownTeams[]> {
  // Fresh aliases: one just added on /admin/teams unblocks the close.
  await ensureTeamAliases(true)
  const known = teamNamesOf(table)
  if (!known) {
    // Never block a close because of the guard itself; other checks
    // (isTableComplete, NO_TABLE) already reject empty tables.
    console.warn(
      `[bet-team-guard] ${year}: table has no team names; check skipped`
    )
    return []
  }

  const memberships = await client.userBetGroup.findMany({
    where: {
      ...(groupId ? { groupId } : {}),
      requestStatus: { status: 'APPROVED' },
      group: {
        groupSeasons: {
          some: includeManuallyClosed ? { year } : { year, closedById: null },
        },
      },
    },
    select: { groupId: true, userId: true },
  })
  if (memberships.length === 0) return []

  const members = new Set(
    memberships.map((member) => `${member.groupId}:${member.userId}`)
  )
  const groupIds = [...new Set(memberships.map((member) => member.groupId))]

  const bets = await client.bet.findMany({
    where: { season: year, groupId: groupId ?? { in: groupIds } },
    select: { id: true, userId: true, groupId: true, predictions: true },
  })

  const ranked = bets.filter(
    (bet) => bet.groupId !== null && members.has(`${bet.groupId}:${bet.userId}`)
  )

  // Extra picks (bonus, kamikaze) score by team name too. Only picks of a
  // rule enabled for that season count: the others are ignored when scoring.
  const specialPicks = await client.betSpecialPick.findMany({
    where: {
      season: year,
      groupId: groupId ?? { in: groupIds },
      OR: [
        {
          kind: 'BONUS',
          group: { groupSeasons: { some: { year, bonusRuleEnabled: true } } },
        },
        {
          kind: 'KAMIKAZE',
          group: {
            groupSeasons: { some: { year, kamikazeRuleEnabled: true } },
          },
        },
      ],
    },
    select: { id: true, userId: true, groupId: true, team: true },
  })
  const rankedPicks = specialPicks
    .filter((pick) => members.has(`${pick.groupId}:${pick.userId}`))
    .map((pick) => ({
      id: `special:${pick.id}`,
      userId: pick.userId,
      groupId: pick.groupId,
      predictions: [pick.team],
    }))

  return findBetsWithUnknownTeams([...ranked, ...rankedPicks], known)
}

/** Throws UnknownBetTeamsError when any ranked bet has an unknown team. */
export async function assertBetTeamsKnown(
  year: number,
  table: unknown,
  options: BetTeamCheckOptions = {}
): Promise<void> {
  const problems = await findUnknownBetTeams(year, table, options)
  if (problems.length > 0) throw new UnknownBetTeamsError(year, problems)
}
