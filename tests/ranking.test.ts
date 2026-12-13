import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { rankLeaderboard } from '@/repositories/brazuerao.repository'

const entry = (username: string, perRule: number[]) => ({
  userId: username,
  username,
  groupId: 'g1',
  predictions: [],
  totalScore: perRule.reduce((sum, s) => sum + s, 0),
  score: perRule.map((score, i) => ({ ruleId: `r${i}`, score, teams: [] })),
})

describe('rankLeaderboard', () => {
  it('a true tie shares the position (1, 1, 3), alphabetical display order', () => {
    const ranked = rankLeaderboard([
      entry('carla', [3, 10, 2]),
      entry('bruno', [0, 10, 1]),
      entry('ana', [3, 10, 2]),
    ])
    expect(ranked.map((e) => [e.username, e.position])).toEqual([
      ['ana', 1],
      ['carla', 1],
      ['bruno', 3],
    ])
  })

  it('same total: breaks the tie rule by rule in priority order', () => {
    const ranked = rankLeaderboard([
      entry('ana', [0, 12, 3]),
      entry('bia', [3, 10, 2]),
    ])
    expect(ranked.map((e) => [e.username, e.position])).toEqual([
      ['bia', 1],
      ['ana', 2],
    ])
  })

  it('does not mutate the input array', () => {
    const entries = [entry('b', [1]), entry('a', [5])]
    rankLeaderboard(entries)
    expect(entries.map((e) => e.username)).toEqual(['b', 'a'])
  })
})
