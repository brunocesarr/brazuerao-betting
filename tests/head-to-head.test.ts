import { buildHeadToHead } from '@/utils/head-to-head.utils'
import { describe, expect, it } from 'vitest'

describe('buildHeadToHead', () => {
  const a = ['Flamengo', 'Palmeiras', 'Cruzeiro', 'Bahia']
  const b = ['Flamengo', 'Cruzeiro', 'Palmeiras', 'Vasco']

  it('lines the bets up and counts equal positions', () => {
    const h = buildHeadToHead(a, b)
    expect(h.rows.map((r) => r.same)).toEqual([true, false, false, false])
    expect(h.samePositions).toBe(1)
  })

  it('measures distance only over teams in both bets', () => {
    // Flamengo 0, Palmeiras 1, Cruzeiro 1 -> 2/3
    expect(buildHeadToHead(a, b).avgDistance).toBe(0.7)
  })

  it('lists the biggest disagreements first, ignoring equal ones', () => {
    const h = buildHeadToHead(
      ['A', 'B', 'C', 'D', 'E'],
      ['E', 'B', 'C', 'D', 'A']
    )
    expect(h.biggestGaps[0]).toMatchObject({ team: 'A', diff: 4 })
    expect(h.biggestGaps.map((g) => g.team)).toEqual(['A', 'E'])
  })

  it('matches names ignoring accents and case', () => {
    expect(buildHeadToHead(['Grêmio'], ['gremio']).samePositions).toBe(1)
  })

  it('identical bets', () => {
    const h = buildHeadToHead(a, a)
    expect(h.samePositions).toBe(4)
    expect(h.avgDistance).toBe(0)
    expect(h.biggestGaps).toEqual([])
  })
})
