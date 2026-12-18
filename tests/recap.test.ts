import { buildRecap } from '@/utils/recap.utils'
import { describe, expect, it } from 'vitest'

const teams = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']

describe('buildRecap', () => {
  const table = teams.map((name, i) => ({ name, position: i + 1 }))

  it('finds the best exact hit and the biggest miss', () => {
    const r = buildRecap(['A', 'C', 'B', 'D', 'H', 'F', 'G', 'E'], table)
    expect(r.exactCount).toBe(4) // A, D, F and G
    expect(r.best).toMatchObject({ team: 'A', predicted: 1, delta: 0 })
    expect(r.worst?.team).toBe('H')
    expect(Math.abs(r.worst!.delta)).toBe(3)
  })

  it('ignores teams missing from the final table', () => {
    expect(buildRecap(['Z'], table)).toEqual({
      exactCount: 0,
      best: null,
      worst: null,
    })
  })
})
