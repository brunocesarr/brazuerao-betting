import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prisma: {
    userBetGroup: { findMany: vi.fn() },
    bet: { findMany: vi.fn() },
    betSpecialPick: { findMany: vi.fn() },
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))

import {
  assertBetTeamsKnown,
  findUnknownBetTeams,
  UnknownBetTeamsError,
} from '@/lib/bet-team-guard'

const TABLE = [
  { position: 1, played: 38, name: 'Flamengo' },
  { position: 2, played: 38, name: 'Palmeiras' },
  { position: 3, played: 38, name: 'Bragantino' },
]

describe('bet-team-guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([
      { groupId: 'g1', userId: 'u1' },
      { groupId: 'g1', userId: 'u2' },
    ])
    mocks.prisma.bet.findMany.mockResolvedValue([])
    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([])
  })

  it('also checks the team of extra picks (bonus, kamikaze) of members', async () => {
    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([
      { id: 'p1', userId: 'u1', groupId: 'g1', team: 'Flamengo' },
      { id: 'p2', userId: 'u2', groupId: 'g1', team: 'Time Que Nao Existe' },
      // not an approved member of g1: ignored
      { id: 'p3', userId: 'u9', groupId: 'g1', team: 'Outro Inexistente' },
    ])

    const problems = await findUnknownBetTeams(2026, TABLE)

    expect(problems).toEqual([
      {
        betId: 'special:p2',
        userId: 'u2',
        groupId: 'g1',
        unknown: ['Time Que Nao Existe'],
      },
    ])
  })

  it('skips the check (never blocks) when the table has no team names', async () => {
    await expect(findUnknownBetTeams(2026, [])).resolves.toEqual([])
    expect(mocks.prisma.userBetGroup.findMany).not.toHaveBeenCalled()
  })

  it('only looks at APPROVED members of groups in the season', async () => {
    await findUnknownBetTeams(2026, TABLE)

    const [{ where }] = mocks.prisma.userBetGroup.findMany.mock.calls[0]
    expect(where.requestStatus).toEqual({ status: 'APPROVED' })
    expect(where.group).toEqual({ groupSeasons: { some: { year: 2026 } } })
  })

  it('skips hand-finalized groups when includeManuallyClosed is false', async () => {
    await findUnknownBetTeams(2026, TABLE, { includeManuallyClosed: false })

    const [{ where }] = mocks.prisma.userBetGroup.findMany.mock.calls[0]
    expect(where.group).toEqual({
      groupSeasons: { some: { year: 2026, closedById: null } },
    })
  })

  it('accepts aliases and ignores bets from non-members', async () => {
    mocks.prisma.bet.findMany.mockResolvedValue([
      {
        id: 'ok',
        userId: 'u1',
        groupId: 'g1',
        predictions: ['flamengo', 'Palmeiras', 'Red Bull Bragantino'],
      },
      {
        id: 'outsider',
        userId: 'u9',
        groupId: 'g1',
        predictions: ['Grêmio', 'Inter', 'Santos'],
      },
    ])

    await expect(findUnknownBetTeams(2026, TABLE)).resolves.toEqual([])
  })

  it('reports members whose bets have unknown teams', async () => {
    mocks.prisma.bet.findMany.mockResolvedValue([
      {
        id: 'bad',
        userId: 'u2',
        groupId: 'g1',
        predictions: ['Flamengo', 'Grêmio', 'Palmeiras'],
      },
    ])

    await expect(findUnknownBetTeams(2026, TABLE)).resolves.toEqual([
      { betId: 'bad', userId: 'u2', groupId: 'g1', unknown: ['Grêmio'] },
    ])
  })

  it('assertBetTeamsKnown throws UnknownBetTeamsError with the names', async () => {
    mocks.prisma.bet.findMany.mockResolvedValue([
      {
        id: 'bad',
        userId: 'u1',
        groupId: 'g1',
        predictions: ['Inter', 'Flamengo', 'Grêmio'],
      },
    ])

    const error = await assertBetTeamsKnown(2026, TABLE).catch((e) => e)
    expect(error).toBeInstanceOf(UnknownBetTeamsError)
    expect(error.unknownNames).toEqual(['Grêmio', 'Inter'])
    expect(error.message).toContain('RAW_TEAM_ALIASES')
  })
})
