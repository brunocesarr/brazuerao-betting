/**
 * Checks database invariants Prisma cannot express in schema.prisma.
 * Run after `prisma migrate deploy` (see package.json).
 *
 * - Hard checks exit with 1 on failure so CI/deploy stops.
 * - Soft checks only print warnings (legacy data must not block deploys).
 */
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import 'dotenv/config'
import { normalizeTeamName } from '../utils/team-name.utils'

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
})

/** How many offending bets to print per season. */
const MAX_REPORTED_BETS = 10

/** HARD: one default bet (groupId NULL) per user and season. */
async function checkSingleDefaultBet(): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ indexdef: string }[]>`
    SELECT indexdef FROM pg_indexes
    WHERE schemaname = current_schema()
      AND indexname = 'Bet_userId_groupId_season_key'`

  const definition = rows[0]?.indexdef ?? ''
  if (!/NULLS NOT DISTINCT/i.test(definition)) {
    console.error(
      '[db-check] Bet_userId_groupId_season_key is missing NULLS NOT DISTINCT: ' +
        'users can have several default bets per season again. ' +
        `Current definition: ${definition || '(index not found)'}`
    )
    return false
  }

  console.info('[db-check] OK: one default bet per user and season')
  return true
}

/** Team names from Season.teams / Season.finalStandings (objects or strings). */
const teamNamesOf = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) return null

  const names = value.flatMap((item) => {
    if (typeof item === 'string') return item.trim() ? [item] : []
    if (item && typeof item === 'object') {
      const { name } = item as { name?: unknown }
      if (typeof name === 'string' && name.trim()) return [name]
    }
    return []
  })

  return names.length > 0 ? names : null
}

/**
 * SOFT: every team in Bet.predictions must exist in the season team list.
 * An unknown name scores zero silently, and a season close would freeze
 * that wrong result. Fix by adding an alias in utils/team-name.utils.ts.
 */
async function checkBetTeamNames(): Promise<void> {
  const seasons = await prisma.season.findMany({
    select: { year: true, teams: true, finalStandings: true },
    orderBy: { year: 'asc' },
  })

  let offending = 0

  for (const season of seasons) {
    const names =
      teamNamesOf(season.finalStandings) ?? teamNamesOf(season.teams)
    if (!names) continue

    const known = new Set(names.map(normalizeTeamName))
    const bets = await prisma.bet.findMany({
      where: { season: season.year },
      select: { id: true, userId: true, groupId: true, predictions: true },
    })

    const problems = bets.flatMap((bet) => {
      const predictions = Array.isArray(bet.predictions)
        ? bet.predictions.filter((p): p is string => typeof p === 'string')
        : []
      const unknown = predictions.filter(
        (name) => !known.has(normalizeTeamName(name))
      )
      return unknown.length > 0 ? [{ bet, unknown }] : []
    })

    if (problems.length === 0) continue
    offending += problems.length

    console.warn(
      `[db-check] WARN ${season.year}: ${problems.length} aposta(s) com times ` +
        'fora da lista da temporada (pontuam zero para esses times).'
    )
    problems.slice(0, MAX_REPORTED_BETS).forEach(({ bet, unknown }) => {
      console.warn(
        `  - bet ${bet.id} (user ${bet.userId}, group ${bet.groupId ?? 'default'}): ` +
          unknown.map((name) => `"${name}"`).join(', ')
      )
    })
  }

  if (offending === 0) {
    console.info('[db-check] OK: all bet team names match their season')
  }
}

async function main() {
  const ok = await checkSingleDefaultBet()
  if (!ok) {
    process.exitCode = 1
    return
  }

  await checkBetTeamNames()
}

main()
  .catch((error) => {
    console.error('[db-check] failed:', error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
