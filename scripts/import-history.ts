/**
 * Loads past seasons of one group from scripts/data/brazuerao-history.ts.
 * Each year is scored with the group's frozen rules of --rules-from
 * (default 2026), with that year's `rulePoints` applied (e.g. the old
 * champion = 5 of 2023-2025). The rules of --rules-from are never changed.
 *
 *   npm run import:history -- --group ID_DO_GRUPO            (dry run)
 *   npm run import:history -- --group ID_DO_GRUPO --apply    (writes)
 *
 * Options:
 *   --years 2023,2025   only these years
 *   --rules-from 2026   whose frozen rules to start from
 *   --exclude a,b       participants (spreadsheet name or e-mail) left out of
 *                       THIS group, e.g. an admin who only manages it
 *   --force             replace a year already loaded for this group
 *
 * Real e-mails are NOT in the versioned spreadsheet data: they are read
 * from scripts/data/participant-emails.local.json (gitignored;
 * { "Nome na planilha": "email" }) or from the file in HISTORY_EMAILS_FILE.
 *
 * Only APPROVED members of the group are loaded (the live ranking rule),
 * minus --exclude. Skipped participants are listed; bets and results this
 * script created for them earlier are removed when the year is rewritten.
 *
 * Per year, in one transaction: Season (FINISHED + final table, shared by
 * every group), the group's GroupSeason (closed, with that year's rules
 * snapshot), the bets and the frozen GroupSeasonResult rows.
 */
import { fetchGloboStandings } from '@/lib/globo-esporte'
import {
  filterParticipants,
  HistoryDataError,
  type HistoryParticipant,
  resolveExclusions,
  sameStandings,
  scoreYear,
  type SkippedParticipant,
  unknownRuleTypes,
  type ValidatedYear,
  validateHistory,
  withRuleOverrides,
} from '@/lib/history-import'
import { prisma } from '@/lib/prisma'
import { getActiveSeasonYear } from '@/lib/season'
import { zonedDateTimeToUtc } from '@/lib/timezone'
import type { LeaderboardEntry } from '@/repositories/brazuerao.repository'
import { getGroupSeasonRules } from '@/repositories/group-season.repository'
import { HISTORY, TEAM_ALIASES } from '@/scripts/data/brazuerao-history'
import {
  type ParticipantEmails,
  requireParticipantEmails,
} from '@/scripts/participant-emails'
import { type TeamPositionAPIResponse } from '@/types/api'
import { type BetRuleDBModel } from '@/types/entities'
import { normalizeTeamName } from '@/utils/team-name.utils'
import { Prisma } from '@prisma/client'

const args = process.argv.slice(2)
const hasFlag = (name: string) => args.includes(`--${name}`)
const option = (name: string) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}
const fail = (message: string): never => {
  throw new Error(message)
}

/** Same default deadline the app uses: Jan 28, 17:59:59 Brasília time. */
const historicDeadline = (year: number) =>
  zonedDateTimeToUtc({
    year,
    month: 1,
    day: 28,
    hour: 17,
    minute: 59,
    second: 59,
  })

/** Rule as stored in GroupSeason.rulesSnapshot. */
type SnapshotRule = { ruleType: string; points: number } & Record<
  string,
  unknown
>

interface YearPlan {
  year: ValidatedYear
  ranking: LeaderboardEntry[]
  /** Frozen rules of this year (with its rulePoints applied). */
  rulesSnapshot: Prisma.InputJsonValue
  /** Accounts skipped this year whose old script-made rows must go. */
  staleUserIds: string[]
}

const describeRules = (
  rules: { ruleType: string; points: number; cumulative?: boolean }[]
) =>
  rules
    .map(
      (rule) =>
        `${rule.ruleType}=${rule.points}${rule.cumulative ? ' (cumulativa)' : ''}`
    )
    .join(', ')

/** Spreadsheet name -> account. Missing ones are skipped, not fatal. */
async function resolveAccounts(
  participants: string[],
  emails: ParticipantEmails
) {
  const accounts = new Map<string, HistoryParticipant>()
  const missing = new Map<string, string>()

  for (const participant of participants) {
    const email = emails[participant]?.trim()
    if (!email) {
      missing.set(participant, 'sem e-mail no arquivo de e-mails')
      continue
    }
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, name: true },
    })
    if (!user) {
      missing.set(participant, `nenhuma conta com o e-mail ${email}`)
      continue
    }
    accounts.set(participant, { userId: user.id, username: user.name })
  }

  const ids = Array.from(accounts.values()).map((account) => account.userId)
  if (new Set(ids).size !== ids.length) {
    throw new HistoryDataError([
      'Dois participantes apontam para a mesma conta',
    ])
  }
  return { accounts, missing }
}

/** Same membership rule as the live ranking (computeLeaderboard). */
async function loadApprovedMembers(groupId: string): Promise<Set<string>> {
  const rows = await prisma.userBetGroup.findMany({
    where: { groupId, requestStatus: { status: 'APPROVED' } },
    select: { userId: true },
  })
  return new Set(rows.map((row) => row.userId))
}

/**
 * Managers (ADMIN/ROOT) of the group with no bet in it in `year`: they
 * probably only manage it. Reported only, never excluded silently.
 */
async function findManagersWithoutBets(
  groupId: string,
  year: number,
  userIds: string[]
): Promise<Set<string>> {
  if (userIds.length === 0) return new Set()

  const [managers, bettors] = await Promise.all([
    prisma.userBetGroup.findMany({
      where: {
        groupId,
        userId: { in: userIds },
        roleGroup: { name: { in: ['ADMIN', 'ROOT'] } },
      },
      select: { userId: true },
    }),
    prisma.bet.findMany({
      where: { groupId, season: year, userId: { in: userIds } },
      select: { userId: true },
    }),
  ])

  const withBet = new Set(bettors.map((bet) => bet.userId))
  return new Set(
    managers.map((manager) => manager.userId).filter((id) => !withBet.has(id))
  )
}

/** Live GE table, for shields and a spelling check. Optional. */
async function loadLiveTeams(): Promise<Map<string, TeamPositionAPIResponse>> {
  try {
    const live = await fetchGloboStandings()
    return new Map(live.map((team) => [normalizeTeamName(team.name), team]))
  } catch (error) {
    console.warn(
      '[history] tabela do GE indisponível: seguindo sem escudos e sem conferir a grafia',
      (error as Error).message
    )
    return new Map()
  }
}

async function findConflicts(
  groupId: string,
  year: ValidatedYear,
  spreadsheetUserIds: string[],
  force: boolean
): Promise<string[]> {
  const [season, groupSeason, foreignBets] = await Promise.all([
    prisma.season.findUnique({
      where: { year: year.year },
      select: { finalStandings: true },
    }),
    prisma.groupSeason.findUnique({
      where: { groupId_year: { groupId, year: year.year } },
      select: { closedAt: true },
    }),
    // Bets in this group/year by users who are not in the spreadsheet.
    prisma.bet.count({
      where: {
        groupId,
        season: year.year,
        userId: { notIn: spreadsheetUserIds },
      },
    }),
  ])

  const problems: string[] = []

  // The season table is shared by every group: the same table is fine
  // (e.g. loading a second group), a different one needs --force.
  if (
    season?.finalStandings &&
    !sameStandings(season.finalStandings, year.table)
  ) {
    if (force) {
      console.warn(
        `[history] ${year.year}: substituindo a tabela final gravada. Rankings congelados de outros grupos nesse ano foram calculados com a tabela antiga.`
      )
    } else {
      problems.push(
        `${year.year}: a temporada já tem outra tabela final gravada (use --force para substituir)`
      )
    }
  }

  if (groupSeason?.closedAt && !force) {
    problems.push(
      `${year.year}: o grupo já tem ranking congelado (use --force para substituir)`
    )
  }

  if (foreignBets > 0) {
    const message = `${year.year}: ${foreignBets} aposta(s) no grupo de usuários fora da planilha`
    if (force) console.warn(`[history] ${message}; ficam fora do ranking`)
    else problems.push(`${message} (use --force para manter e ignorar)`)
  }

  return problems
}

function printRanking(
  year: ValidatedYear,
  ranking: LeaderboardEntry[],
  rules: BetRuleDBModel[],
  skipped: SkippedParticipant[]
) {
  const label = (ruleId: string) =>
    rules.find((rule) => rule.id === ruleId)?.ruleType ?? ruleId

  console.info(`\n=== ${year.year} (campeão: ${year.table[0].name}) ===`)
  console.info(`regras: ${describeRules(rules)}`)
  console.table(
    ranking.map((entry) => ({
      pos: entry.position,
      participante: entry.username,
      total: entry.totalScore,
      ...Object.fromEntries(entry.score.map((s) => [label(s.ruleId), s.score])),
    }))
  )
  if (skipped.length > 0) {
    console.info(
      `Não carregados: ${skipped.map((s) => `${s.participant} (${s.reason})`).join('; ')}`
    )
  }
}

async function writeYear(
  groupId: string,
  { year, ranking, rulesSnapshot, staleUserIds }: YearPlan
) {
  const deadline = historicDeadline(year.year)
  const closedAt = new Date()
  const table = year.table as unknown as Prisma.InputJsonValue

  await prisma.$transaction(
    async (tx) => {
      const existing = await tx.season.findUnique({
        where: { year: year.year },
        select: { closedAt: true },
      })
      if (existing) {
        await tx.season.update({
          where: { year: year.year },
          data: {
            status: 'FINISHED',
            finalStandings: table,
            closedAt: existing.closedAt ?? closedAt,
          },
        })
      } else {
        await tx.season.create({
          data: {
            year: year.year,
            status: 'FINISHED',
            betsCloseAt: deadline,
            finalStandings: table,
            closedAt,
          },
        })
      }

      const groupSeason = await tx.groupSeason.upsert({
        where: { groupId_year: { groupId, year: year.year } },
        create: {
          groupId,
          year: year.year,
          deadlineAt: deadline,
          rulesSnapshot,
          closedAt,
        },
        // Closed like a league-wide close (not by hand).
        update: {
          deadlineAt: deadline,
          rulesSnapshot,
          closedAt,
          closedById: null,
          finalStandings: Prisma.DbNull,
        },
      })

      // Members being loaded + skipped/excluded participants (rows an
      // earlier run may have created for them).
      const userIds = ranking.map((entry) => entry.userId)
      await tx.bet.deleteMany({
        where: {
          groupId,
          season: year.year,
          userId: { in: [...userIds, ...staleUserIds] },
        },
      })
      await tx.bet.createMany({
        data: ranking.map((entry) => ({
          userId: entry.userId,
          groupId,
          season: year.year,
          predictions: entry.predictions,
          createdAt: deadline,
          updatedAt: deadline,
        })),
      })

      await tx.groupSeasonResult.deleteMany({
        where: { groupSeasonId: groupSeason.id },
      })
      await tx.groupSeasonResult.createMany({
        data: ranking.map((entry, index) => ({
          groupSeasonId: groupSeason.id,
          userId: entry.userId,
          username: entry.username,
          position: entry.position,
          sortOrder: index,
          totalScore: entry.totalScore,
          score: entry.score as unknown as Prisma.InputJsonValue,
          predictions: entry.predictions,
        })),
      })
    },
    { timeout: 60_000, maxWait: 10_000 }
  )
}

async function main() {
  const groupId =
    option('group') ?? fail('Informe o grupo: --group ID_DO_GRUPO')
  const apply = hasFlag('apply')
  const force = hasFlag('force')
  const rulesFrom = Number(option('rules-from') ?? 2026)
  const onlyYears = option('years')?.split(',').map(Number)
  const excludeTokens = (option('exclude') ?? '').split(',')

  const years = HISTORY.filter(
    (year) => !onlyYears || onlyYears.includes(year.year)
  )
  if (years.length === 0) fail('Nenhum ano selecionado')

  // 1) Spreadsheet data (no database needed).
  const validated = validateHistory(years, TEAM_ALIASES)

  // Real e-mails come from the gitignored local file; fail early without it.
  const participantEmails = requireParticipantEmails()

  const participants = Array.from(
    new Set(validated.flatMap((y) => y.bets.map((bet) => bet.participant)))
  )
  const { excluded, unknown } = resolveExclusions(
    excludeTokens,
    participants,
    participantEmails
  )
  if (unknown.length > 0) {
    fail(`--exclude: ninguém na planilha com ${unknown.join(', ')}`)
  }

  // 2) Only finished, past seasons.
  const activeYear = await getActiveSeasonYear()
  const notPast = validated.filter((y) => y.year >= activeYear)
  if (notPast.length > 0) {
    fail(
      `Só temporadas anteriores a ${activeYear} podem ser carregadas: ${notPast.map((y) => y.year).join(', ')}`
    )
  }

  // 3) Group and the base rules (frozen snapshot of --rules-from).
  const group =
    (await prisma.betGroup.findUnique({
      where: { id: groupId },
      select: { id: true, name: true },
    })) ?? fail(`Grupo ${groupId} não encontrado`)

  const source =
    (await prisma.groupSeason.findUnique({
      where: { groupId_year: { groupId, year: rulesFrom } },
      select: { rulesSnapshot: true },
    })) ?? fail(`O grupo não tem regras congeladas para ${rulesFrom}`)

  const baseSnapshot: SnapshotRule[] = Array.isArray(source.rulesSnapshot)
    ? (source.rulesSnapshot as unknown as SnapshotRule[])
    : fail(`As regras congeladas de ${rulesFrom} estão em formato inesperado`)

  const rules = await getGroupSeasonRules(groupId, rulesFrom)
  if (rules.length === 0)
    fail(`As regras de ${rulesFrom} do grupo estão vazias`)

  console.info(
    `[history] grupo "${group.name}", regras de ${rulesFrom}: ${describeRules(rules)}`
  )
  if (excluded.size > 0) {
    console.info(
      `[history] fora deste grupo (--exclude): ${Array.from(excluded).join(', ')}`
    )
  }

  // A rulePoints entry for a rule the group does not have is a typo.
  const badOverrides = validated.flatMap((y) =>
    unknownRuleTypes(rules, y.ruleOverrides).map(
      (ruleType) =>
        `${y.year}: ruleOverrides com ${ruleType}, que o grupo não tem em ${rulesFrom}`
    )
  )
  if (badOverrides.length > 0) throw new HistoryDataError(badOverrides)

  // 4) Accounts, group members and (optional) shields from the live table.
  const { accounts, missing } = await resolveAccounts(
    participants,
    participantEmails
  )
  const members = await loadApprovedMembers(groupId)
  const spreadsheetUserIds = Array.from(accounts.values()).map((a) => a.userId)
  const live = await loadLiveTeams()

  // Admins with no bet in the group this season probably only manage it.
  const candidates = participants.filter((participant) => {
    const account = accounts.get(participant)
    return (
      !excluded.has(participant) && !!account && members.has(account.userId)
    )
  })
  const idleManagers = await findManagersWithoutBets(
    groupId,
    rulesFrom,
    candidates.map((participant) => accounts.get(participant)!.userId)
  )
  candidates
    .filter((participant) =>
      idleManagers.has(accounts.get(participant)!.userId)
    )
    .forEach((participant) =>
      console.warn(
        `[history] ${participant} administra o grupo e não tem aposta em ${rulesFrom} nele. Se só administra, rode com --exclude "${participant}"`
      )
    )

  if (live.size > 0) {
    const names = Array.from(
      new Set(validated.flatMap((y) => y.table.map((team) => team.name)))
    )
    const absent = names.filter((name) => !live.has(normalizeTeamName(name)))
    console.info(
      `[history] fora da tabela atual do GE (normal para quem caiu; confira a grafia dos demais): ${absent.join(', ') || 'nenhum'}`
    )
  }

  // 5) Score every year (members only, that year's rules), then check
  //    conflicts before writing anything.
  const plans: YearPlan[] = []
  const problems: string[] = []

  for (const data of validated) {
    const { year: membersOnly, skipped } = filterParticipants(
      data,
      (participant) => {
        if (excluded.has(participant)) return 'excluído com --exclude'
        const account = accounts.get(participant)
        if (!account) return missing.get(participant) ?? 'sem conta no app'
        return members.has(account.userId)
          ? null
          : 'não é membro aprovado do grupo'
      }
    )

    if (membersOnly.bets.length === 0) {
      console.warn(
        `[history] ${data.year}: nenhum membro do grupo na planilha; ano ignorado`
      )
      continue
    }

    const year: ValidatedYear = {
      ...membersOnly,
      table: membersOnly.table.map((team) => {
        const shield = live.get(normalizeTeamName(team.name))?.shield
        return shield ? { ...team, shield } : team
      }),
    }

    const yearRules = withRuleOverrides(rules, data.ruleOverrides)
    const ranking = scoreYear(year, yearRules, groupId, (participant) => {
      const account = accounts.get(participant)
      if (!account) throw new Error(`Sem conta para ${participant}`)
      return account
    })

    printRanking(year, ranking, yearRules, skipped)
    problems.push(
      ...(await findConflicts(groupId, year, spreadsheetUserIds, force))
    )
    plans.push({
      year,
      ranking,
      rulesSnapshot: withRuleOverrides(
        baseSnapshot,
        data.ruleOverrides
      ) as unknown as Prisma.InputJsonValue,
      staleUserIds: skipped
        .map((s) => accounts.get(s.participant)?.userId)
        .filter((id): id is string => !!id),
    })
  }

  if (problems.length > 0) throw new HistoryDataError(problems)

  if (!apply) {
    console.info('\nSimulação: nada foi gravado. Rode de novo com --apply.')
    return
  }

  for (const plan of plans) {
    await writeYear(groupId, plan)
    console.info(
      `[history] ${plan.year.year} gravado: ${plan.ranking.length} apostas`
    )
  }
}

main()
  .catch((error) => {
    console.error(error instanceof HistoryDataError ? error.message : error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
