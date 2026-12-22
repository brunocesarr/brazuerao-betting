/**
 * Fills the Team table (stage 1 of "teams by id"): one team per club found
 * in the season team lists and final tables, plus the built-in aliases.
 * Idempotent and additive (see utils/team-seed.utils.ts). Prints the plan;
 * pass --apply to write it.
 *
 *   npm run teams:seed            # dry run
 *   npm run teams:seed -- --apply
 */
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import 'dotenv/config'
import { slugifyTeamName as slugify } from '../utils/team-name.utils'
import { planTeamSeed } from '../utils/team-seed.utils'

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
})

const namesOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .map((entry) => (entry as { name?: unknown })?.name)
        .filter((name): name is string => typeof name === 'string')
    : []

async function main() {
  const apply = process.argv.includes('--apply')

  const [seasons, existing] = await Promise.all([
    prisma.season.findMany({
      orderBy: { year: 'desc' },
      select: { year: true, teams: true, finalStandings: true },
    }),
    prisma.team.findMany({ select: { id: true, name: true, aliases: true } }),
  ])
  const seasonNames = seasons.flatMap((season) => [
    ...namesOf(season.teams),
    ...namesOf(season.finalStandings),
  ])

  const plan = planTeamSeed(existing, seasonNames)
  console.info(
    `[teams:seed] ${plan.create.length} to create, ${plan.addAliases.length} to gain aliases`
  )
  for (const team of plan.create) {
    console.info(
      `  + ${team.name}${team.aliases.length ? ` (${team.aliases.join(', ')})` : ''}`
    )
  }
  for (const team of plan.addAliases) {
    console.info(`  ~ ${team.name}: ${team.aliases.join(', ')}`)
  }

  if (!apply) {
    console.info('[teams:seed] dry run: pass --apply to write')
    return
  }

  const usedSlugs = new Set(
    (await prisma.team.findMany({ select: { slug: true } })).map((t) => t.slug)
  )
  for (const team of plan.create) {
    let slug = slugify(team.name)
    for (let n = 2; usedSlugs.has(slug); n++)
      slug = `${slugify(team.name)}-${n}`
    usedSlugs.add(slug)
    await prisma.team.create({ data: { ...team, slug } })
  }
  for (const team of plan.addAliases) {
    await prisma.team.update({
      where: { id: team.id },
      data: { aliases: team.aliases },
    })
  }
  console.info('[teams:seed] done')
}

main()
  .catch((error) => {
    console.error('[teams:seed] failed:', error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
