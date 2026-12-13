import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'

const mocks = vi.hoisted(() => {
  const state: { deadlineAt: Date | null } = { deadlineAt: null }
  const tx = {
    groupSeason: { findUnique: vi.fn(), update: vi.fn() },
    betGroup: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
    $queryRaw: vi.fn(),
  }
  const prisma = {
    groupSeason: { findUnique: vi.fn() },
    bet: { aggregate: vi.fn() },
    userBetGroup: { aggregate: vi.fn() },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  }
  return {
    state,
    tx,
    prisma,
    computeLeaderboard: vi.fn(),
    ensureGroupSeason: vi.fn(),
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/group-roles', () => ({
  assertGroupManager: vi.fn().mockResolvedValue({}),
}))
vi.mock('@/lib/season', () => ({
  getActiveSeason: vi.fn().mockResolvedValue({ year: 2026, status: 'LOCKED' }),
}))
vi.mock('@/lib/season-lifecycle', () => ({
  isTableComplete: () => true,
  missingMatchesTolerance: () => 0,
}))
vi.mock('@/lib/standings', () => ({
  getLiveStandings: vi.fn().mockResolvedValue([
    { position: 1, played: 2, name: 'Flamengo' },
    { position: 2, played: 2, name: 'Palmeiras' },
  ]),
}))
vi.mock('@/repositories/brazuerao.repository', () => ({
  computeLeaderboard: mocks.computeLeaderboard,
}))
vi.mock('@/repositories/group-season.repository', () => ({
  ensureGroupSeason: mocks.ensureGroupSeason,
}))

import { finalizeGroupSeason } from '@/lib/group-season-finalize'

const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
const emptyAggregate = { _count: { _all: 0 }, _max: { updatedAt: null } }

describe('finalizeGroupSeason (#5)', () => {
  /** finalize warns when it reopens the bets; silenced here and asserted. */
  let warnLog: MockInstance<typeof console.warn>
  let errorLog: MockInstance<typeof console.error>

  beforeEach(() => {
    warnLog = vi.spyOn(console, 'warn').mockImplementation(() => {})
    errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})

    mocks.state.deadlineAt = null
    mocks.prisma.groupSeason.findUnique.mockResolvedValue({ closedAt: null })
    mocks.prisma.bet.aggregate.mockResolvedValue(emptyAggregate)
    mocks.prisma.userBetGroup.aggregate.mockResolvedValue(emptyAggregate)
    mocks.tx.groupSeason.findUnique.mockResolvedValue({ deadlineAt: FUTURE })
    mocks.tx.betGroup.findUniqueOrThrow.mockResolvedValue({
      deadlineAt: FUTURE,
    })
    mocks.ensureGroupSeason.mockResolvedValue({ id: 'gs1', deadlineAt: FUTURE })
    mocks.tx.groupSeason.update.mockImplementation(
      async ({ data }: { data: { deadlineAt: Date } }) => {
        mocks.state.deadlineAt = data.deadlineAt
        return {}
      }
    )
    mocks.tx.$queryRaw.mockImplementation(async () => [
      { id: 'gs1', closedAt: null, deadlineAt: mocks.state.deadlineAt },
    ])
    mocks.computeLeaderboard.mockRejectedValue(new Error('boom'))
  })

  it('if scoring fails, reopens the bets with the previous deadline', async () => {
    await expect(finalizeGroupSeason('admin', 'g1')).rejects.toThrow('boom')

    const gsCalls = mocks.tx.groupSeason.update.mock.calls
    expect(gsCalls).toHaveLength(2) // closes, then reopens
    expect(gsCalls[1][0].data.deadlineAt).toEqual(FUTURE)

    const legacyCalls = mocks.tx.betGroup.update.mock.calls
    expect(legacyCalls[legacyCalls.length - 1][0].data.deadlineAt).toEqual(
      FUTURE
    )

    expect(warnLog).toHaveBeenCalledWith(
      `[group-season] finalize g1/2026 failed; bets reopened until ${FUTURE.toISOString()}`
    )
    expect(errorLog).not.toHaveBeenCalled()
  })

  it('does not reopen if the deadline was changed in the meantime', async () => {
    mocks.tx.$queryRaw.mockResolvedValue([
      {
        id: 'gs1',
        closedAt: null,
        deadlineAt: new Date('2027-02-01T00:00:00Z'),
      },
    ])

    await expect(finalizeGroupSeason('admin', 'g1')).rejects.toThrow('boom')
    expect(mocks.tx.groupSeason.update).toHaveBeenCalledTimes(1) // closing only
    expect(warnLog).not.toHaveBeenCalled()
  })
})
