import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildTable } from './fixtures'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import {
  isTableComplete,
  missingMatchesTolerance,
} from '@/lib/season-lifecycle'

const withPlayed = (overrides: Record<number, number>) =>
  buildTable().map((team) => ({
    ...team,
    played: overrides[team.position] ?? team.played,
  }))

describe('isTableComplete', () => {
  it('20 teams with 38 matches: complete', () => {
    expect(isTableComplete(buildTable())).toBe(true)
  })

  it('one match missing: incomplete without tolerance', () => {
    expect(isTableComplete(withPlayed({ 5: 37, 9: 37 }))).toBe(false)
  })

  it('tolerance 1: accepts two teams one match short', () => {
    expect(isTableComplete(withPlayed({ 5: 37, 9: 37 }), 1)).toBe(true)
  })

  it('tolerance 1: rejects three teams short or a team two matches short', () => {
    expect(isTableComplete(withPlayed({ 1: 37, 2: 37, 3: 37 }), 1)).toBe(false)
    expect(isTableComplete(withPlayed({ 1: 36 }), 1)).toBe(false)
  })

  it('more matches than possible, or fewer than 2 teams: invalid', () => {
    expect(isTableComplete(withPlayed({ 1: 39 }))).toBe(false)
    expect(isTableComplete(buildTable(['Flamengo']))).toBe(false)
  })
})

describe('missingMatchesTolerance', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('strict during the season year, 1 from Jan 1 (Brasília) of the next year', () => {
    vi.stubEnv('SEASON_MAX_MISSING_MATCHES', '')
    expect(
      missingMatchesTolerance(2026, new Date('2026-12-13T15:00:00Z'))
    ).toBe(0)
    expect(
      missingMatchesTolerance(2026, new Date('2027-01-01T02:59:59Z'))
    ).toBe(0)
    expect(
      missingMatchesTolerance(2026, new Date('2027-01-01T03:00:00Z'))
    ).toBe(1)
  })

  it('SEASON_MAX_MISSING_MATCHES overrides', () => {
    vi.stubEnv('SEASON_MAX_MISSING_MATCHES', '3')
    expect(
      missingMatchesTolerance(2026, new Date('2026-06-01T00:00:00Z'))
    ).toBe(3)
  })
})
