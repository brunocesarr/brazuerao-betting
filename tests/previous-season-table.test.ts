import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getSeasonByYear: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/globo-esporte', () => ({ fetchGloboStandings: vi.fn() }))
vi.mock('@/lib/season', () => ({
  getActiveSeasonYear: vi.fn(),
  getSeasonByYear: mocks.getSeasonByYear,
}))

import { isPreviousSeasonTable, isSameSeasonTable } from '@/lib/standings'
import { type TeamPositionAPIResponse } from '@/types/api'

const TEAMS = [
  'Botafogo',
  'Palmeiras',
  'Flamengo',
  'Fortaleza',
  'Internacional',
  'São Paulo',
  'Corinthians',
  'Bahia',
  'Cruzeiro',
  'Vasco',
  'Vitória',
  'Atlético-MG',
  'Fluminense',
  'Grêmio',
  'Juventude',
  'Bragantino',
  'Athletico-PR',
  'Criciúma',
  'Atlético-GO',
  'Cuiabá',
]

const table = (names: string[], played = 38): TeamPositionAPIResponse[] =>
  names.map(
    (name, index) =>
      ({ name, position: index + 1, played }) as TeamPositionAPIResponse
  )

/** Next season: the bottom 4 go down, 4 promoted clubs come up. */
const NEXT_SEASON = [
  ...TEAMS.slice(0, 16),
  'Santos',
  'Mirassol',
  'Sport',
  'Ceará',
]

describe('isSameSeasonTable', () => {
  it('matches an identical table', () => {
    expect(isSameSeasonTable(table(TEAMS), table(TEAMS))).toBe(true)
  })

  it('matches despite different games played and order (late game, STJD)', () => {
    const changed = table([...TEAMS].reverse(), 37)
    expect(isSameSeasonTable(table(TEAMS), changed)).toBe(true)
  })

  it('matches despite accents/case and one renamed club', () => {
    const typed = TEAMS.map((name) => name.toUpperCase())
    typed[0] = 'Botafogo RJ'
    expect(isSameSeasonTable(table(TEAMS), table(typed))).toBe(true)
  })

  it('never matches the next season (4 clubs changed)', () => {
    expect(isSameSeasonTable(table(TEAMS), table(NEXT_SEASON, 3))).toBe(false)
    expect(isSameSeasonTable(table(TEAMS), table(NEXT_SEASON, 38))).toBe(false)
  })

  it('does not match tables of different sizes or empty tables', () => {
    expect(isSameSeasonTable(table(TEAMS), table(TEAMS.slice(0, 19)))).toBe(
      false
    )
    expect(isSameSeasonTable([], [])).toBe(false)
  })
})

describe('isPreviousSeasonTable', () => {
  beforeEach(() => mocks.getSeasonByYear.mockReset())

  it("recognizes last year's table even when the frozen copy differs slightly", async () => {
    const frozen = table(TEAMS)
    frozen[3] = { ...frozen[3], played: 37 }
    mocks.getSeasonByYear.mockResolvedValue({ finalStandings: frozen })
    await expect(isPreviousSeasonTable(table(TEAMS), 2027)).resolves.toBe(true)
    expect(mocks.getSeasonByYear).toHaveBeenCalledWith(2026)
  })

  it('accepts the new season table', async () => {
    mocks.getSeasonByYear.mockResolvedValue({ finalStandings: table(TEAMS) })
    await expect(
      isPreviousSeasonTable(table(NEXT_SEASON, 5), 2027)
    ).resolves.toBe(false)
  })

  it('is false without a frozen previous table', async () => {
    mocks.getSeasonByYear.mockResolvedValue(null)
    await expect(isPreviousSeasonTable(table(TEAMS), 2027)).resolves.toBe(false)
  })
})
