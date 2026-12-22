import { existsSync, readdirSync, readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'

const MIGRATIONS = path.join(process.cwd(), 'prisma', 'migrations')
const INDEX = 'Bet_userId_groupId_season_key'

describe('migrations (#7)', () => {
  it(`the last migration touching ${INDEX} keeps NULLS NOT DISTINCT`, () => {
    const touching = readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .map((name) => ({
        name,
        file: path.join(MIGRATIONS, name, 'migration.sql'),
      }))
      .filter(({ file }) => existsSync(file))
      .map(({ name, file }) => ({ name, sql: readFileSync(file, 'utf8') }))
      // Quoted, so "SecondHalfBet_userId_groupId_season_key" (another
      // table's index ending in the same name) does not count.
      .filter(({ sql }) => sql.includes(`"${INDEX}"`))

    expect(touching.length).toBeGreaterThan(0)
    const last = touching[touching.length - 1]
    expect(
      last.sql,
      `${last.name} recreates ${INDEX} without NULLS NOT DISTINCT`
    ).toMatch(/NULLS NOT DISTINCT/i)
  })
})
