/**
 * Checks database invariants Prisma cannot express in schema.prisma.
 * Run after `prisma migrate deploy` (see package.json). Exits with 1 on
 * failure so CI/deploy stops.
 */
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import 'dotenv/config'

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
})

async function main() {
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
    process.exitCode = 1
    return
  }

  console.info('[db-check] OK: one default bet per user and season')
}

main()
  .catch((error) => {
    console.error('[db-check] failed:', error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
