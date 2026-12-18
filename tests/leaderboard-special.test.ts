import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTable, defaultRules, TEAM_NAMES } from './fixtures'

const mocks = vi.hoisted(() => ({
  prisma: {
    userBetGroup: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
    betSpecialPick: { findMany: vi.fn() },
  },
  getUserBetsByGroupId: vi.fn(),
  getGroupSeasonRules: vi.fn(),
  getSpecialRuleSettings: vi.fn(),
  getFrozenLeaderboard: vi.fn(),
  getStandings: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/season', () => ({ getActiveSeasonYear: vi.fn() }))
vi.mock('@/lib/standings', () => ({ getStandings: mocks.getStandings }))
vi.mock('@/repositories/group-season.repository', () => ({
  getFrozenLeaderboard: mocks.getFrozenLeaderboard,
  getGroupSeasonRules: mocks.getGroupSeasonRules,
  getSpecialRuleSettings: mocks.getSpecialRuleSettings,
}))
vi.mock('@/repositories/user-bet.repository', () => ({
  createUserBet: vi.fn(),
  getUserBets: vi.fn(),
  getUserBetsByGroupId: mocks.getUserBetsByGroupId,
}))
vi.mock('@/repositories/request-status.repository', () => ({
  getAllRequestStatus: vi.fn(),
  getCurrentRequestsByGroupId: vi.fn(),
  updateRequestStatus: vi.fn(),
}))
vi.mock('@/repositories/roles-repository', () => ({
  getAllGroupRoles: vi.fn(),
}))
vi.mock('@/repositories/rules.repository', () => ({ getAllBetRules: vi.fn() }))
vi.mock('@/repositories/user-bet-group.repository', () => ({
  createNewBetGroup: vi.fn(),
  deleteBetGroup: vi.fn(),
  getAllGroups: vi.fn(),
  getUserGroups: vi.fn(),
  joinBetGroup: vi.fn(),
  unfollowBetGroup: vi.fn(),
}))
vi.mock('@/repositories/user.repository', () => ({
  createUser: vi.fn(),
  existsUser: vi.fn(),
  getUserById: vi.fn(),
}))

import {
  computeLeaderboard,
  getLeaderboard,
} from '@/repositories/brazuerao.repository'

const table = buildTable()
const stdTotal = 3 + 19 * 2 // perfect bet: champion + 19 exact positions

const pickRow = (overrides: object) => ({
  userId: 'u1',
  kind: 'BONUS',
  team: 'Flamengo',
  position: 1,
  status: 'ACTIVE',
  _count: { contests: 0 },
  ...overrides,
})

describe('leaderboard with extra rules', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([{ userId: 'u1' }])
    mocks.prisma.user.findMany.mockResolvedValue([{ id: 'u1', name: 'Ana' }])
    mocks.getUserBetsByGroupId.mockResolvedValue([
      { userId: 'u1', predictions: TEAM_NAMES },
    ])
    mocks.getGroupSeasonRules.mockResolvedValue(defaultRules())
    mocks.getSpecialRuleSettings.mockResolvedValue({
      bonus: true,
      kamikaze: true,
    })
    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([
      pickRow({ kind: 'BONUS', team: 'Flamengo', position: 1 }),
      pickRow({ kind: 'KAMIKAZE', team: 'Sport', position: 3 }),
    ])
  })

  it('live: the total is standard only; extras are a projection', async () => {
    const [row] = await computeLeaderboard('g1', 2026, table)

    expect(row.totalScore).toBe(stdTotal)
    expect(row.score).toHaveLength(3)
    expect(row.special).toEqual({
      final: false,
      lines: [
        expect.objectContaining({ kind: 'BONUS', score: 4 }),
        expect.objectContaining({ kind: 'KAMIKAZE', score: -4 }),
      ],
    })
  })

  it('freeze: extras are added to the score and the total (+4 bonus, -4 kamikaze)', async () => {
    const [row] = await computeLeaderboard('g1', 2026, table, {
      includeSpecial: true,
    })

    expect(row.score.map((s) => s.ruleId)).toEqual([
      'champion',
      'position',
      'zone',
      'SPECIAL_BONUS',
      'SPECIAL_KAMIKAZE',
    ])
    expect(row.totalScore).toBe(stdTotal + 4 - 4)
    expect(row.special?.final).toBe(true)
  })

  it('freeze: the extras can change who wins', async () => {
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([
      { userId: 'u1' },
      { userId: 'u2' },
    ])
    mocks.prisma.user.findMany.mockResolvedValue([
      { id: 'u1', name: 'Ana' },
      { id: 'u2', name: 'Bia' },
    ])
    // Bia's main bet is 1 point worse (two teams swapped in the middle)
    const worse = [...TEAM_NAMES]
    ;[worse[10], worse[11]] = [worse[11], worse[10]]
    mocks.getUserBetsByGroupId.mockResolvedValue([
      { userId: 'u1', predictions: TEAM_NAMES },
      { userId: 'u2', predictions: worse },
    ])
    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([
      pickRow({ userId: 'u1', kind: 'KAMIKAZE', team: 'Sport', position: 3 }),
      pickRow({ userId: 'u2', kind: 'BONUS', team: 'Flamengo', position: 1 }),
    ])

    const live = await computeLeaderboard('g1', 2026, table)
    const frozen = await computeLeaderboard('g1', 2026, table, {
      includeSpecial: true,
    })

    expect(live.map((r) => r.username)).toEqual(['Ana', 'Bia'])
    expect(frozen.map((r) => r.username)).toEqual(['Bia', 'Ana'])
  })

  it('rules switched off: no lines, no extra entries, picks ignored', async () => {
    mocks.getSpecialRuleSettings.mockResolvedValue({
      bonus: false,
      kamikaze: false,
    })
    const [row] = await computeLeaderboard('g1', 2026, table, {
      includeSpecial: true,
    })

    expect(row.score).toHaveLength(3)
    expect(row.totalScore).toBe(stdTotal)
    expect(row.special?.lines).toEqual([])
    expect(mocks.prisma.betSpecialPick.findMany).not.toHaveBeenCalled()
  })

  it('a denied bonus pick scores 0 and a contested one stays active', async () => {
    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([
      pickRow({ kind: 'BONUS', status: 'DENIED' }),
    ])
    let [row] = await computeLeaderboard('g1', 2026, table)
    expect(row.special?.lines[0]).toMatchObject({ score: 0, status: 'DENIED' })

    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([
      pickRow({ kind: 'BONUS', _count: { contests: 2 } }),
    ])
    ;[row] = await computeLeaderboard('g1', 2026, table)
    expect(row.special?.lines[0]).toMatchObject({ score: 4, contests: 2 })
  })

  it('a closed season returns the frozen rows with the picks attached', async () => {
    mocks.getFrozenLeaderboard.mockResolvedValue([
      {
        userId: 'u1',
        username: 'Ana',
        groupId: 'g1',
        predictions: TEAM_NAMES,
        totalScore: 99,
        position: 1,
        score: [{ ruleId: 'SPECIAL_BONUS', score: 4, teams: ['Flamengo'] }],
      },
    ])
    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([
      pickRow({ kind: 'BONUS' }),
    ])

    const [row] = await getLeaderboard('g1', 2026)

    expect(row.totalScore).toBe(99)
    expect(row.special).toEqual({
      final: true,
      lines: [expect.objectContaining({ kind: 'BONUS', score: 4 })],
    })
  })
})
