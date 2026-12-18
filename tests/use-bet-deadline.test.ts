import { getBetDeadlineState } from '@/lib/hooks/useBetDeadline'
import { type UserBetGroup } from '@/types/domain'
import { describe, expect, it } from 'vitest'

const DEADLINE = new Date('2027-01-28T20:59:59.000Z')
const groups = [
  {
    groupId: 'g1',
    name: 'G1',
    isPrivate: true,
    allowPublicViewing: false,
    deadlineAt: DEADLINE,
  },
] as UserBetGroup[]

describe('getBetDeadlineState', () => {
  it('no group selected: not expired', () => {
    expect(getBetDeadlineState(null, groups, Date.now())).toEqual({
      isExpired: false,
      deadline: null,
    })
  })

  it('unknown group: expired', () => {
    expect(getBetDeadlineState('x', groups, Date.now()).isExpired).toBe(true)
  })

  it('expires exactly at the deadline (#6)', () => {
    const t = DEADLINE.getTime()
    expect(getBetDeadlineState('g1', groups, t - 1).isExpired).toBe(false)
    expect(getBetDeadlineState('g1', groups, t).isExpired).toBe(true)
  })

  it('accepts the deadline as an ISO string (API JSON)', () => {
    const fromApi = [
      { ...groups[0], deadlineAt: DEADLINE.toISOString() },
    ] as unknown as UserBetGroup[]
    expect(
      getBetDeadlineState('g1', fromApi, DEADLINE.getTime() + 1).isExpired
    ).toBe(true)
  })
})
