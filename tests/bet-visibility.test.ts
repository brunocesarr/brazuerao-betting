import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getGroupSeason: vi.fn(),
  getGroupDeadline: vi.fn(),
}))

vi.mock('@/repositories/group-season.repository', () => mocks)

import { areBetsRevealed, redactEntries } from '@/lib/bet-visibility'

const entry = (userId: string) => ({
  userId,
  username: userId,
  predictions: ['Flamengo', 'Palmeiras'],
  score: [{ ruleId: 'r1', score: 3, teams: ['Flamengo'] }],
})

describe('redactEntries', () => {
  const rows = [entry('me'), entry('other')]

  it('before the lock hides others but keeps the viewer', () => {
    const [mine, theirs] = redactEntries(rows, 'me', false)
    expect(mine.predictions).toEqual(['Flamengo', 'Palmeiras'])
    expect(mine.score[0].teams).toEqual(['Flamengo'])
    expect(theirs.predictions).toEqual([])
    expect(theirs.score[0]).toEqual({ ruleId: 'r1', score: 3, teams: [] })
  })

  it('anonymous viewers see nobody before the lock', () => {
    expect(
      redactEntries(rows, undefined, false).every(
        (row) => row.predictions.length === 0
      )
    ).toBe(true)
  })

  it('does not mutate its input', () => {
    redactEntries(rows, 'me', false)
    expect(rows[1].predictions).toHaveLength(2)
  })

  it('hides extra picks from outsiders before the lock, not from members', () => {
    const special = {
      final: false,
      lines: [{ kind: 'BONUS', team: 'Remo', position: 1 }],
    }
    const withPicks = [
      { ...entry('me'), special },
      { ...entry('other'), special },
    ]

    const forOutsider = redactEntries(withPicks, undefined, false, {
      viewerIsMember: false,
    })
    expect(forOutsider.every((row) => row.special?.lines.length === 0)).toBe(
      true
    )

    const [, forMember] = redactEntries(withPicks, 'me', false, {
      viewerIsMember: true,
    })
    expect(forMember.special?.lines).toHaveLength(1)

    expect(
      redactEntries(withPicks, undefined, true, { viewerIsMember: false })[1]
        .special?.lines
    ).toHaveLength(1)
  })

  it('after the lock everything is visible', () => {
    expect(redactEntries(rows, 'me', true)).toBe(rows)
  })
})

describe('areBetsRevealed', () => {
  const now = new Date('2027-01-28T12:00:00Z')

  beforeEach(() => {
    mocks.getGroupSeason.mockResolvedValue(null)
  })

  it('closed season is revealed whatever the deadline says', async () => {
    mocks.getGroupSeason.mockResolvedValue({ closedAt: new Date() })
    await expect(areBetsRevealed('g', 2027, now)).resolves.toBe(true)
  })

  it('reveals exactly at the deadline, not before', async () => {
    mocks.getGroupDeadline.mockResolvedValue(new Date(now.getTime() + 1))
    await expect(areBetsRevealed('g', 2027, now)).resolves.toBe(false)
    mocks.getGroupDeadline.mockResolvedValue(now)
    await expect(areBetsRevealed('g', 2027, now)).resolves.toBe(true)
  })
})
