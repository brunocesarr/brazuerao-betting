import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTable, TEAM_NAMES } from './fixtures'

const agg = (count: number, at: string | null) => ({
  _count: { _all: count },
  _max: {
    updatedAt: at ? new Date(at) : null,
    createdAt: at ? new Date(at) : null,
  },
})

const mocks = vi.hoisted(() => ({
  prisma: {
    bet: { aggregate: vi.fn() },
    userBetGroup: { aggregate: vi.fn() },
    betSpecialPick: { aggregate: vi.fn() },
    betSpecialPickContest: { aggregate: vi.fn() },
    groupSeason: { findUnique: vi.fn() },
    scoringRuleBetGroup: { findMany: vi.fn() },
    user: { aggregate: vi.fn() },
    leaderboardCache: { findUnique: vi.fn(), upsert: vi.fn() },
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))

import {
  leaderboardCacheKey,
  leaderboardDataFingerprint,
  withLeaderboardCache,
} from '@/lib/leaderboard-cache'
import { type LeaderboardEntry } from '@/types/domain'

const TABLE = buildTable(TEAM_NAMES, 10)
const ENTRIES = [
  { userId: 'ana', username: 'Ana', totalScore: 10, position: 1 },
] as unknown as LeaderboardEntry[]

const stubData = (betsAt = '2026-05-01T00:00:00Z') => {
  mocks.prisma.bet.aggregate.mockResolvedValue(agg(3, betsAt))
  mocks.prisma.userBetGroup.aggregate.mockResolvedValue(agg(4, '2026-01-01'))
  mocks.prisma.betSpecialPick.aggregate.mockResolvedValue(agg(0, null))
  mocks.prisma.betSpecialPickContest.aggregate.mockResolvedValue(agg(0, null))
  mocks.prisma.groupSeason.findUnique.mockResolvedValue({
    updatedAt: new Date('2026-01-02'),
  })
  mocks.prisma.scoringRuleBetGroup.findMany.mockResolvedValue([
    { ruleId: 'champion' },
    { ruleId: 'position' },
  ])
  mocks.prisma.user.aggregate.mockResolvedValue(agg(0, '2026-01-03'))
}

describe('leaderboardCacheKey', () => {
  it('changes with the table, the data and the deploy', () => {
    const base = leaderboardCacheKey(TABLE, 'data')
    expect(leaderboardCacheKey(TABLE, 'data')).toBe(base)

    const swapped = buildTable(
      [TEAM_NAMES[1], TEAM_NAMES[0], ...TEAM_NAMES.slice(2)],
      10
    )
    expect(leaderboardCacheKey(swapped, 'data')).not.toBe(base)
    expect(leaderboardCacheKey(buildTable(TEAM_NAMES, 11), 'data')).not.toBe(
      base
    )
    expect(leaderboardCacheKey(TABLE, 'other')).not.toBe(base)

    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abc123')
    expect(leaderboardCacheKey(TABLE, 'data')).not.toBe(base)
    vi.unstubAllEnvs()
  })
})

describe('leaderboardDataFingerprint', () => {
  beforeEach(() => vi.clearAllMocks())

  it('moves when a bet is saved', async () => {
    stubData('2026-05-01T00:00:00Z')
    const before = await leaderboardDataFingerprint('g1', 2026)
    stubData('2026-05-02T00:00:00Z')
    expect(await leaderboardDataFingerprint('g1', 2026)).not.toBe(before)
  })

  it('moves when the rules linked to the group change', async () => {
    stubData()
    const before = await leaderboardDataFingerprint('g1', 2026)
    mocks.prisma.scoringRuleBetGroup.findMany.mockResolvedValue([
      { ruleId: 'champion' },
    ])
    expect(await leaderboardDataFingerprint('g1', 2026)).not.toBe(before)
  })
})

describe('withLeaderboardCache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stubData()
  })

  it('same table and data: reuses the stored ranking, no scoring', async () => {
    const key = leaderboardCacheKey(
      TABLE,
      await leaderboardDataFingerprint('g1', 2026)
    )
    mocks.prisma.leaderboardCache.findUnique.mockResolvedValue({
      key,
      entries: ENTRIES,
    })
    const compute = vi.fn()

    await expect(
      withLeaderboardCache('g1', 2026, TABLE, compute)
    ).resolves.toEqual(ENTRIES)
    expect(compute).not.toHaveBeenCalled()
    expect(mocks.prisma.leaderboardCache.upsert).not.toHaveBeenCalled()
  })

  it('something changed: recomputes and stores it with the new key', async () => {
    mocks.prisma.leaderboardCache.findUnique.mockResolvedValue({
      key: 'stale',
      entries: [],
    })
    const compute = vi.fn().mockResolvedValue(ENTRIES)

    await expect(
      withLeaderboardCache('g1', 2026, TABLE, compute)
    ).resolves.toEqual(ENTRIES)
    expect(compute).toHaveBeenCalledOnce()
    expect(mocks.prisma.leaderboardCache.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { groupId_season: { groupId: 'g1', season: 2026 } },
        update: expect.objectContaining({
          key: expect.stringMatching(/^[0-9a-f]{64}$/),
          entries: ENTRIES,
        }),
      })
    )
  })

  it('cache unavailable (read or write fails): still answers the ranking', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.prisma.leaderboardCache.findUnique.mockRejectedValue(new Error('x'))
    mocks.prisma.leaderboardCache.upsert.mockRejectedValue(new Error('y'))
    const compute = vi.fn().mockResolvedValue(ENTRIES)

    await expect(
      withLeaderboardCache('g1', 2026, TABLE, compute)
    ).resolves.toEqual(ENTRIES)
  })

  it('a scoring error is not swallowed', async () => {
    mocks.prisma.leaderboardCache.findUnique.mockResolvedValue(null)
    await expect(
      withLeaderboardCache('g1', 2026, TABLE, () =>
        Promise.reject(new Error('boom'))
      )
    ).rejects.toThrow('boom')
  })
})
