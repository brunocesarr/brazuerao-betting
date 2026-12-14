import { prisma } from '@/lib/prisma'
import { currentYearInBrazil } from '@/lib/timezone'

/**
 * One-off fix: seasons of a year that has not started yet must not be
 * open for bets. Moves them back to UPCOMING; groups already carried over
 * (GroupSeason) and existing bets are kept untouched. On Jan 1 the cron or
 * the first request opens the season again.
 */
async function main() {
  const year = currentYearInBrazil()
  const { count } = await prisma.season.updateMany({
    where: { year: { gt: year }, status: { in: ['OPEN', 'LOCKED'] } },
    data: { status: 'UPCOMING' },
  })
  console.log(
    `[fix-early-open-season] ${count} future season(s) moved back to UPCOMING (current year: ${year})`
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
