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
    betSpecialPick: { aggregate: vi.fn() },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  }
  return {
    state,
    tx,
    prisma,
    computeLeaderboard: vi.fn(),
    ensureGroupSeason: vi.fn(),
    setGroupSeasonDeadline: vi.fn(),
    findUnknownBetTeams: vi.fn(),
    tableComplete: { value: true },
    isGroupOwner: vi.fn(),
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/group-roles', () => ({
  assertGroupManager: vi.fn().mockResolvedValue({}),
  isGroupOwner: mocks.isGroupOwner,
}))
vi.mock('@/lib/season', () => ({
  getActiveSeason: vi.fn().mockResolvedValue({ year: 2026, status: 'LOCKED' }),
}))
vi.mock('@/lib/season-lifecycle', () => ({
  isTableComplete: () => mocks.tableComplete.value,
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
  setGroupSeasonDeadline: mocks.setGroupSeasonDeadline,
}))
// The team-name guard has its own tests (tests/bet-team-guard.test.ts).
vi.mock('@/lib/bet-team-guard', () => ({
  findUnknownBetTeams: mocks.findUnknownBetTeams,
}))

import {
  finalizeGroupSeason,
  GroupSeasonFinalizeError,
} from '@/lib/group-season-finalize'

const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
const emptyAggregate = { _count: { _all: 0 }, _max: { updatedAt: null } }

type DeadlineClient = typeof mocks.tx

describe('finalizeGroupSeason (#5)', () => {
  /** finalize warns when it reopens the bets; silenced here and asserted. */
  let warnLog: MockInstance<typeof console.warn>
  let errorLog: MockInstance<typeof console.error>

  beforeEach(() => {
    vi.clearAllMocks()
    warnLog = vi.spyOn(console, 'warn').mockImplementation(() => {})
    errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})

    mocks.state.deadlineAt = null
    mocks.tableComplete.value = true
    mocks.prisma.groupSeason.findUnique.mockResolvedValue({ closedAt: null })
    mocks.prisma.bet.aggregate.mockResolvedValue(emptyAggregate)
    mocks.prisma.userBetGroup.aggregate.mockResolvedValue(emptyAggregate)
    mocks.prisma.betSpecialPick.aggregate.mockResolvedValue(emptyAggregate)
    mocks.tx.groupSeason.findUnique.mockResolvedValue({ deadlineAt: FUTURE })
    mocks.tx.betGroup.findUniqueOrThrow.mockResolvedValue({
      deadlineAt: FUTURE,
    })
    mocks.ensureGroupSeason.mockResolvedValue({ id: 'gs1', deadlineAt: FUTURE })
    // Same contract as the real helper: GroupSeason + legacy mirror, both
    // on the client it receives (the caller's transaction).
    mocks.setGroupSeasonDeadline.mockImplementation(
      async (
        groupId: string,
        year: number,
        deadlineAt: Date,
        client: DeadlineClient
      ) => {
        await client.groupSeason.update({
          where: { groupId_year: { groupId, year } },
          data: { deadlineAt },
        })
        await client.betGroup.update({
          where: { id: groupId },
          data: { deadlineAt },
        })
        return { id: 'gs1', deadlineAt }
      }
    )
    mocks.tx.groupSeason.update.mockImplementation(
      async ({ data }: { data: { deadlineAt: Date } }) => {
        mocks.state.deadlineAt = data.deadlineAt
        return {}
      }
    )
    mocks.tx.$queryRaw.mockImplementation(async () => [
      { id: 'gs1', closedAt: null, deadlineAt: mocks.state.deadlineAt },
    ])
    // Default: every bet uses known teams, so the guard lets it through.
    mocks.findUnknownBetTeams.mockResolvedValue([])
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

  it('writes deadlines only through setGroupSeasonDeadline, inside the transaction', async () => {
    await expect(finalizeGroupSeason('admin', 'g1')).rejects.toThrow('boom')

    const calls = mocks.setGroupSeasonDeadline.mock.calls
    expect(calls).toHaveLength(2)

    // Phase 1: close now (a Date before FUTURE), on the transaction client.
    const [closeGroupId, closeYear, closeDeadline, closeClient] = calls[0]
    expect([closeGroupId, closeYear]).toEqual(['g1', 2026])
    expect(closeDeadline.getTime()).toBeLessThan(FUTURE.getTime())
    expect(closeClient).toBe(mocks.tx)

    // Undo: previous deadline restored, on the transaction client.
    expect(calls[1]).toEqual(['g1', 2026, FUTURE, mocks.tx])

    // Every legacy write came from the helper (one per deadline write).
    expect(mocks.tx.betGroup.update).toHaveBeenCalledTimes(2)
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
    expect(mocks.setGroupSeasonDeadline).toHaveBeenCalledTimes(1)
    expect(warnLog).not.toHaveBeenCalled()
  })

  it('does not touch the deadline when bets were already closed', async () => {
    const PAST = new Date(Date.now() - 60_000)
    mocks.ensureGroupSeason.mockResolvedValue({ id: 'gs1', deadlineAt: PAST })

    await expect(finalizeGroupSeason('admin', 'g1')).rejects.toThrow('boom')
    expect(mocks.setGroupSeasonDeadline).not.toHaveBeenCalled()
    expect(warnLog).not.toHaveBeenCalled()
  })

  describe('team-name guard', () => {
    const unknownProblem = {
      betId: 'b1',
      userId: 'u1',
      groupId: 'g1',
      unknown: ['Grêmio'],
    }

    it('checks only this group, against the live table, after closing bets', async () => {
      await expect(finalizeGroupSeason('admin', 'g1')).rejects.toThrow('boom')

      expect(mocks.findUnknownBetTeams).toHaveBeenCalledTimes(1)
      expect(mocks.findUnknownBetTeams).toHaveBeenCalledWith(
        2026,
        [
          { position: 1, played: 2, name: 'Flamengo' },
          { position: 2, played: 2, name: 'Palmeiras' },
        ],
        { groupId: 'g1' }
      )
      // Phase 1 (closing bets) runs before the guard.
      expect(
        mocks.setGroupSeasonDeadline.mock.invocationCallOrder[0]
      ).toBeLessThan(mocks.findUnknownBetTeams.mock.invocationCallOrder[0])
    })

    it('refuses with UNKNOWN_TEAMS, does not score and reopens the bets', async () => {
      mocks.findUnknownBetTeams.mockResolvedValue([unknownProblem])

      await expect(finalizeGroupSeason('admin', 'g1')).rejects.toMatchObject({
        name: 'GroupSeasonFinalizeError',
        code: 'UNKNOWN_TEAMS',
        details: { bets: 1, teams: ['Grêmio'] },
      })

      expect(mocks.computeLeaderboard).not.toHaveBeenCalled()

      const gsCalls = mocks.tx.groupSeason.update.mock.calls
      expect(gsCalls).toHaveLength(2) // closes, then reopens
      expect(gsCalls[1][0].data.deadlineAt).toEqual(FUTURE)
      expect(warnLog).toHaveBeenCalledWith(
        `[group-season] finalize g1/2026 failed; bets reopened until ${FUTURE.toISOString()}`
      )
    })

    it('skips the guard with allowUnknownTeams', async () => {
      mocks.findUnknownBetTeams.mockResolvedValue([unknownProblem])

      await expect(
        finalizeGroupSeason('admin', 'g1', { allowUnknownTeams: true })
      ).rejects.toThrow('boom')

      expect(mocks.findUnknownBetTeams).not.toHaveBeenCalled()
      expect(mocks.computeLeaderboard).toHaveBeenCalled()
    })
  })
})

describe('finalizeGroupSeason: early finalization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.tableComplete.value = false
    mocks.prisma.groupSeason.findUnique.mockResolvedValue({ closedAt: null })
  })

  it('asks to force while the league is still running', async () => {
    await expect(finalizeGroupSeason('admin', 'g1')).rejects.toMatchObject({
      code: 'TABLE_INCOMPLETE',
    })
  })

  it('only the owner may force it', async () => {
    mocks.isGroupOwner.mockResolvedValue(false)
    const error = await finalizeGroupSeason('admin', 'g1', {
      force: true,
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GroupSeasonFinalizeError)
    expect(error).toMatchObject({ code: 'OWNER_ONLY' })
    expect(mocks.setGroupSeasonDeadline).not.toHaveBeenCalled()
  })
})
