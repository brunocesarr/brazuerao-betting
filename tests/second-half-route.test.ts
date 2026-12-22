import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTable, defaultRules, TEAM_NAMES } from './fixtures'

const mocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    secondHalfBet: { upsert: vi.fn() },
  }
  return {
    tx,
    session: { current: null as { user: { id: string } } | null },
    canViewGroup: vi.fn(),
    assertGroupMember: vi.fn(),
    getScoringTableForGroup: vi.fn(),
    getSeasonTeams: vi.fn(),
    prisma: {
      betGroup: { findUniqueOrThrow: vi.fn() },
      groupSeason: { findUnique: vi.fn() },
      userBetGroup: { findFirst: vi.fn(), findMany: vi.fn() },
      secondHalfBet: { findMany: vi.fn() },
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    },
  }
})

vi.mock('next-auth', () => ({
  getServerSession: vi.fn(async () => mocks.session.current),
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/group-access', () => ({ canViewGroup: mocks.canViewGroup }))
vi.mock('@/lib/group-roles', () => ({
  assertGroupMember: mocks.assertGroupMember,
  GroupForbiddenError: class GroupForbiddenError extends Error {},
}))
vi.mock('@/lib/season', () => ({
  getActiveSeasonYear: vi.fn().mockResolvedValue(2026),
  resolveSeasonYear: vi.fn(async (param: string | null) =>
    Number(param ?? 2026)
  ),
}))
vi.mock('@/lib/final-standings', () => ({
  getScoringTableForGroup: mocks.getScoringTableForGroup,
}))
vi.mock('@/repositories/group-season.repository', () => ({
  getGroupSeasonRules: vi.fn(async () => defaultRules()),
}))
vi.mock('@/lib/bet-visibility', async () => {
  const actual = await vi.importActual<typeof import('@/lib/bet-visibility')>(
    '@/lib/bet-visibility'
  )
  return { redactEntries: actual.redactEntries }
})
vi.mock('@/lib/season-teams', () => ({
  getSeasonTeams: mocks.getSeasonTeams,
  isOfficialTeamList: () => true,
}))

import { GET, PUT } from '@/app/api/groups/[groupId]/second-half/route'
import { GroupForbiddenError } from '@/lib/group-roles'

const params = { params: Promise.resolve({ groupId: 'g1' }) }
const get = () =>
  GET(
    new NextRequest('http://localhost/api/groups/g1/second-half?season=2026'),
    params
  )
const put = (body: unknown) =>
  PUT(
    new NextRequest('http://localhost/api/groups/g1/second-half', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
    params
  )

const HOUR = 3_600_000
const at = (hours: number) => new Date(Date.now() + hours * HOUR)

const groupSeason = (overrides = {}) => ({
  deadlineAt: at(-24 * 60),
  closedAt: null,
  secondHalfEnabled: true,
  secondHalfDeadlineAt: at(24),
  ...overrides,
})

/** Ana and Caio bet the real table; Bia bets it upside down. */
const reversed = [...TEAM_NAMES].reverse()

const bets = [
  { userId: 'ana', predictions: TEAM_NAMES, user: { name: 'Ana' } },
  { userId: 'bia', predictions: reversed, user: { name: 'Bia' } },
  { userId: 'caio', predictions: TEAM_NAMES, user: { name: 'Caio' } },
]

describe('GET /api/groups/[groupId]/second-half', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.session.current = { user: { id: 'bia' } }
    mocks.canViewGroup.mockResolvedValue(true)
    mocks.prisma.betGroup.findUniqueOrThrow.mockResolvedValue({ name: 'Bolão' })
    mocks.prisma.groupSeason.findUnique.mockResolvedValue(groupSeason())
    mocks.prisma.userBetGroup.findFirst.mockResolvedValue({
      requestStatus: { status: 'APPROVED' },
    })
    // Caio left the group.
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([
      { userId: 'ana' },
      { userId: 'bia' },
    ])
    mocks.prisma.secondHalfBet.findMany.mockResolvedValue(bets)
    mocks.getScoringTableForGroup.mockResolvedValue({
      table: buildTable(TEAM_NAMES),
      closed: false,
    })
  })

  it('no access: 404', async () => {
    mocks.canViewGroup.mockResolvedValue(false)
    expect((await get()).status).toBe(404)
  })

  it('off for the season: disabled, nothing else read', async () => {
    mocks.prisma.groupSeason.findUnique.mockResolvedValue(
      groupSeason({ secondHalfEnabled: false })
    )
    const body = await (await get()).json()
    expect(body).toMatchObject({ status: 'disabled', ranking: [] })
    expect(mocks.prisma.secondHalfBet.findMany).not.toHaveBeenCalled()
  })

  it('open: members can bet; others’ bets hidden; only approved members ranked', async () => {
    const body = await (await get()).json()

    expect(body.status).toBe('open')
    expect(body.revealed).toBe(false)
    expect(body.viewer).toEqual({
      isMember: true,
      canBet: true,
      bet: reversed,
    })
    expect(body.ranking.map((row: { userId: string }) => row.userId)).toEqual([
      'ana',
      'bia',
    ])
    const [ana, bia] = body.ranking
    expect(ana.position).toBe(1)
    expect(ana.totalScore).toBeGreaterThan(bia.totalScore)
    expect(ana.predictions).toEqual([])
    expect(bia.predictions).toEqual(reversed)
  })

  it('after its deadline: revealed, no more bets', async () => {
    mocks.prisma.groupSeason.findUnique.mockResolvedValue(
      groupSeason({ secondHalfDeadlineAt: at(-1) })
    )
    const body = await (await get()).json()
    expect(body.status).toBe('locked')
    expect(body.viewer.canBet).toBe(false)
    expect(body.ranking[0].predictions).toEqual(TEAM_NAMES)
  })

  it('season frozen: every bet is ranked, people who left included', async () => {
    mocks.prisma.groupSeason.findUnique.mockResolvedValue(
      groupSeason({ closedAt: new Date(), secondHalfDeadlineAt: at(-24) })
    )
    const body = await (await get()).json()
    expect(body.status).toBe('closed')
    expect(body.ranking.map((row: { userId: string }) => row.userId)).toEqual([
      'ana',
      'caio',
      'bia',
    ])
    expect(
      body.ranking.map((row: { position: number }) => row.position)
    ).toEqual([1, 1, 3])
  })

  it('table unavailable: the state still comes, the ranking is empty', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.getScoringTableForGroup.mockRejectedValue(new Error('down'))
    const body = await (await get()).json()
    expect(body).toMatchObject({ status: 'open', tableAvailable: false })
    expect(body.ranking).toEqual([])
  })
})

describe('PUT /api/groups/[groupId]/second-half', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.session.current = { user: { id: 'bia' } }
    mocks.assertGroupMember.mockResolvedValue({})
    mocks.getSeasonTeams.mockResolvedValue({
      source: 'official',
      teams: TEAM_NAMES.map((name) => ({ name })),
    })
    mocks.tx.$queryRaw.mockResolvedValue([groupSeason()])
    mocks.tx.secondHalfBet.upsert.mockResolvedValue({
      predictions: reversed,
      updatedAt: new Date(),
    })
  })

  it('signed out: 401', async () => {
    mocks.session.current = null
    expect((await put({ predictions: reversed })).status).toBe(401)
  })

  it('duplicated or missing teams: 400, nothing saved', async () => {
    expect((await put({ predictions: ['Flamengo', 'Flamengo'] })).status).toBe(
      400
    )
    expect((await put({ predictions: TEAM_NAMES.slice(0, 19) })).status).toBe(
      400
    )
    expect(mocks.tx.secondHalfBet.upsert).not.toHaveBeenCalled()
  })

  it('open: saves (creates or replaces) the bet for the active season', async () => {
    const response = await put({ predictions: reversed })
    expect(response.status).toBe(200)
    expect(mocks.tx.secondHalfBet.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_groupId_season: { userId: 'bia', groupId: 'g1', season: 2026 },
        },
        create: expect.objectContaining({ predictions: reversed }),
        update: { predictions: reversed },
      })
    )
  })

  it('outside the window (deadline passed, off, or before the main deadline): 409', async () => {
    for (const row of [
      groupSeason({ secondHalfDeadlineAt: at(-1) }),
      groupSeason({ secondHalfEnabled: false }),
      groupSeason({ deadlineAt: at(1) }),
      groupSeason({ closedAt: new Date() }),
    ]) {
      mocks.tx.$queryRaw.mockResolvedValue([row])
      expect((await put({ predictions: reversed })).status).toBe(409)
    }
    expect(mocks.tx.secondHalfBet.upsert).not.toHaveBeenCalled()
  })

  it('not a member: 403', async () => {
    mocks.assertGroupMember.mockRejectedValue(new GroupForbiddenError('no'))
    expect((await put({ predictions: reversed })).status).toBe(403)
  })
})
