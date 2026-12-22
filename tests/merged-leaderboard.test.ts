import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTable, defaultRules, TEAM_NAMES } from './fixtures'

import {
  mergedEntryKey,
  parseGroupIds,
  rankMergedEntries,
  scoringFingerprint,
} from '@/utils/merged-leaderboard.utils'

const NO_SPECIAL = {
  bonus: false,
  kamikaze: false,
  bonusPoints: null,
  kamikazeMultiplier: 2,
  kamikazePenalty: null,
}

describe('parseGroupIds', () => {
  it('splits, trims and drops blanks and repeats, keeping the order', () => {
    expect(parseGroupIds(' b, a ,,b,c ')).toEqual(['b', 'a', 'c'])
    expect(parseGroupIds(null)).toEqual([])
    expect(parseGroupIds('')).toEqual([])
  })
})

describe('scoringFingerprint', () => {
  it('ignores rule ids, descriptions and order; looks at the content', () => {
    const a = defaultRules()
    const b = defaultRules()
      .reverse()
      .map((rule) => ({ ...rule, id: `x-${rule.id}`, description: 'outra' }))
    expect(scoringFingerprint(a, NO_SPECIAL, false)).toBe(
      scoringFingerprint(b, NO_SPECIAL, false)
    )
  })

  it('differs when points, extra rules or the frozen state differ', () => {
    const base = scoringFingerprint(defaultRules(), NO_SPECIAL, false)
    const morePoints = defaultRules().map((rule) =>
      rule.id === 'champion' ? { ...rule, points: 5 } : rule
    )
    expect(scoringFingerprint(morePoints, NO_SPECIAL, false)).not.toBe(base)
    expect(
      scoringFingerprint(
        defaultRules(),
        { ...NO_SPECIAL, bonus: true, bonusPoints: 3 },
        false
      )
    ).not.toBe(base)
    expect(scoringFingerprint(defaultRules(), NO_SPECIAL, true)).not.toBe(base)
  })

  it('settings of a disabled extra rule do not matter', () => {
    expect(
      scoringFingerprint(
        defaultRules(),
        { ...NO_SPECIAL, bonusPoints: 9, kamikazePenalty: -4 },
        false
      )
    ).toBe(scoringFingerprint(defaultRules(), NO_SPECIAL, false))
  })
})

const row = (
  username: string,
  groupName: string,
  totalScore: number,
  score: number[]
) => ({
  username,
  groupName,
  totalScore,
  score: score.map((value) => ({ score: value })),
})

describe('rankMergedEntries', () => {
  it('comparable: same order and tie-break as a group ranking', () => {
    const ranked = rankMergedEntries(
      [
        row('Ana', 'A', 10, [0, 6, 4]),
        row('Bia', 'B', 10, [3, 4, 3]),
        row('Caio', 'A', 12, [3, 6, 3]),
      ],
      true
    )
    expect(ranked.map((r) => [r.username, r.position])).toEqual([
      ['Caio', 1],
      ['Bia', 2],
      ['Ana', 3],
    ])
  })

  it('not comparable: only totals count, equal totals share the position', () => {
    const ranked = rankMergedEntries(
      [
        row('Bia', 'B', 10, [3, 4, 3]),
        row('Ana', 'A', 10, [0, 6, 4]),
        row('Caio', 'A', 12, [3, 6, 3]),
        row('Ana', 'B', 7, [0, 4, 3]),
      ],
      false
    )
    expect(ranked.map((r) => [r.username, r.groupName, r.position])).toEqual([
      ['Caio', 'A', 1],
      ['Ana', 'A', 2],
      ['Bia', 'B', 2],
      ['Ana', 'B', 4],
    ])
  })

  it('keys rows by group and user (one person, two bets)', () => {
    expect(mergedEntryKey({ groupId: 'g1', userId: 'u1' })).not.toBe(
      mergedEntryKey({ groupId: 'g2', userId: 'u1' })
    )
  })
})

// ---------------------------------------------------------------------------
// buildMergedLeaderboard
// ---------------------------------------------------------------------------

const mocks = vi.hoisted(() => ({
  canViewGroup: vi.fn(),
  isApprovedMember: vi.fn(),
  getLeaderboard: vi.fn(),
  areBetsRevealed: vi.fn(),
  getGroupSeasonRules: vi.fn(),
  getSpecialRuleSettings: vi.fn(),
  getGroupSeason: vi.fn(),
  getScoringTableForGroup: vi.fn(),
  findGroups: vi.fn(),
}))

vi.mock('@/lib/group-access', () => ({
  canViewGroup: mocks.canViewGroup,
  isApprovedMember: mocks.isApprovedMember,
}))
vi.mock('@/lib/bet-visibility', async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    '@/lib/bet-visibility'
  )
  return { ...actual, areBetsRevealed: mocks.areBetsRevealed }
})
vi.mock('@/repositories/brazuerao.repository', () => ({
  getLeaderboard: mocks.getLeaderboard,
}))
vi.mock('@/repositories/group-season.repository', () => ({
  getGroupSeason: mocks.getGroupSeason,
  getGroupSeasonRules: mocks.getGroupSeasonRules,
  getSpecialRuleSettings: mocks.getSpecialRuleSettings,
  getGroupDeadline: vi.fn(),
}))
vi.mock('@/lib/final-standings', () => ({
  getScoringTableForGroup: mocks.getScoringTableForGroup,
}))
vi.mock('@/lib/prisma', () => ({
  prisma: { betGroup: { findMany: mocks.findGroups } },
}))

import {
  buildMergedLeaderboard,
  MergedLeaderboardError,
} from '@/lib/merged-leaderboard'

/** Ranking row as getLeaderboard returns it. */
const entry = (
  userId: string,
  groupId: string,
  predictions: string[],
  totalScore: number
) => ({
  userId,
  username: userId.toUpperCase(),
  groupId,
  predictions,
  totalScore,
  score: [{ ruleId: 'position', score: totalScore, teams: ['Flamengo'] }],
  position: 1,
})

const reversed = [...TEAM_NAMES].reverse()

describe('buildMergedLeaderboard', () => {
  beforeEach(() => {
    mocks.canViewGroup.mockResolvedValue(true)
    mocks.isApprovedMember.mockResolvedValue(true)
    mocks.areBetsRevealed.mockResolvedValue(true)
    mocks.getGroupSeasonRules.mockResolvedValue(defaultRules())
    mocks.getSpecialRuleSettings.mockResolvedValue(NO_SPECIAL)
    mocks.getGroupSeason.mockResolvedValue({ closedAt: null })
    mocks.findGroups.mockResolvedValue([
      { id: 'g1', name: 'Nao Bebo' },
      { id: 'g2', name: 'Damas' },
    ])
    mocks.getLeaderboard.mockImplementation(async (groupId: string) =>
      groupId === 'g1'
        ? [entry('ana', 'g1', TEAM_NAMES, 30), entry('bia', 'g1', reversed, 5)]
        : [entry('ana', 'g2', reversed, 8), entry('caio', 'g2', TEAM_NAMES, 20)]
    )
  })

  const build = (
    overrides: Partial<Parameters<typeof buildMergedLeaderboard>[0]> = {}
  ) =>
    buildMergedLeaderboard({
      groupIds: ['g1', 'g2'],
      season: 2026,
      viewerId: 'ana',
      rulesGroupId: null,
      ...overrides,
    })

  it('a group the viewer cannot open: 404, as for a missing group', async () => {
    mocks.canViewGroup.mockImplementation(async (id: string) => id !== 'g2')
    await expect(build()).rejects.toMatchObject({ status: 404 })
    expect(mocks.getLeaderboard).not.toHaveBeenCalled()
  })

  it('own points: one row per bet, tagged, ranked together', async () => {
    const result = await build()

    expect(result.comparable).toBe(true)
    expect(result.sameScoring).toBe(true)
    expect(
      result.entries.map((e) => [
        e.userId,
        e.groupName,
        e.totalScore,
        e.position,
      ])
    ).toEqual([
      ['ana', 'Nao Bebo', 30, 1],
      ['caio', 'Damas', 20, 2],
      ['ana', 'Damas', 8, 3],
      ['bia', 'Nao Bebo', 5, 4],
    ])
    expect(result.groups).toEqual([
      {
        groupId: 'g1',
        name: 'Nao Bebo',
        participants: 2,
        revealed: true,
        closed: false,
      },
      {
        groupId: 'g2',
        name: 'Damas',
        participants: 2,
        revealed: true,
        closed: false,
      },
    ])
  })

  it('different rules: not comparable, ranked by total only', async () => {
    mocks.getGroupSeasonRules.mockImplementation(async (groupId: string) =>
      groupId === 'g1'
        ? defaultRules()
        : defaultRules().map((r) => ({ ...r, points: r.points * 2 }))
    )
    const result = await build()
    expect(result.sameScoring).toBe(false)
    expect(result.comparable).toBe(false)
  })

  it("re-scoring: everyone scored with the chosen group's rules and table", async () => {
    mocks.getScoringTableForGroup.mockResolvedValue({
      year: 2026,
      closed: false,
      table: buildTable(),
    })

    const result = await build({ rulesGroupId: 'g2' })

    expect(mocks.getScoringTableForGroup).toHaveBeenCalledWith('g2', 2026)
    expect(result.rulesGroupId).toBe('g2')
    expect(result.comparable).toBe(true)
    // Ana (g1) and Caio (g2) both bet the exact table: under the same rules
    // they now tie on top, above their own-group totals.
    const top = result.entries.filter((e) => e.position === 1)
    expect(top.map((e) => e.userId).sort()).toEqual(['ana', 'caio'])
    expect(top[0].totalScore).toBeGreaterThan(30)
    expect(result.entries.every((e) => e.special === undefined)).toBe(true)
  })

  it('re-scoring is refused while some group still hides its bets', async () => {
    mocks.areBetsRevealed.mockImplementation(async (id: string) => id === 'g1')
    const error = await build({ rulesGroupId: 'g1' }).catch((e) => e)
    expect(error).toBeInstanceOf(MergedLeaderboardError)
    expect(error.status).toBe(409)
  })

  it('rules of a group that is not in the merge: 400', async () => {
    await expect(build({ rulesGroupId: 'g9' })).rejects.toMatchObject({
      status: 400,
    })
  })

  it("hides other people's bets of a group that is still secret", async () => {
    mocks.areBetsRevealed.mockImplementation(async (id: string) => id === 'g1')

    const result = await build()

    const caio = result.entries.find((e) => e.userId === 'caio')!
    const anaInG2 = result.entries.find(
      (e) => e.userId === 'ana' && e.groupId === 'g2'
    )!
    const bia = result.entries.find((e) => e.userId === 'bia')!
    expect(caio.predictions).toEqual([])
    expect(caio.score[0].teams).toEqual([])
    expect(caio.totalScore).toBe(20)
    // The viewer's own bet and the revealed group stay visible.
    expect(anaInG2.predictions).toEqual(reversed)
    expect(bia.predictions).toEqual(reversed)
    expect(result.canRescore).toBe(false)
  })
})
