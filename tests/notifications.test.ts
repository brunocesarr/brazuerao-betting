import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const prisma = {
    groupSeason: { findMany: vi.fn() },
    userBetGroup: { findMany: vi.fn() },
    notificationState: { findMany: vi.fn(), upsert: vi.fn() },
    bet: { findMany: vi.fn() },
    betSpecialPick: { findMany: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  }
  return {
    prisma,
    isPushConfigured: vi.fn(),
    sendPushToUsers: vi.fn(),
    getActiveSeason: vi.fn(),
    getStandings: vi.fn(),
    getLeaderboard: vi.fn(),
    getDeadlinesByGroup: vi.fn(),
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/push', () => ({
  isPushConfigured: mocks.isPushConfigured,
  sendPushToUsers: mocks.sendPushToUsers,
}))
vi.mock('@/lib/season', () => ({ getActiveSeason: mocks.getActiveSeason }))
vi.mock('@/lib/standings', () => ({ getStandings: mocks.getStandings }))
vi.mock('@/repositories/brazuerao.repository', () => ({
  getLeaderboard: mocks.getLeaderboard,
}))
vi.mock('@/repositories/group-season.repository', () => ({
  getDeadlinesByGroup: mocks.getDeadlinesByGroup,
}))

import {
  deadlineMessage,
  kamikazeStatus,
  rankMessage,
  runNotificationJob,
} from '@/lib/notifications'

const NOW = new Date('2027-05-10T15:00:00Z')
const HOUR = 60 * 60 * 1000
const table = [
  { name: 'Palmeiras', position: 1 },
  { name: 'Flamengo', position: 2 },
  { name: 'São Paulo', position: 3 },
] as never

describe('messages', () => {
  it('rank: only when going up', () => {
    expect(rankMessage('Firma', 'g1', 3, 3)).toBeNull()
    expect(rankMessage('Firma', 'g1', 3, 5)).toBeNull()
    expect(rankMessage('Firma', 'g1', 7, 4)).toMatchObject({
      title: '📈 Você subiu 3 posições!',
      body: 'Bolão Firma: agora você está em 4º lugar (era 7º).',
      url: '/leaderboard?groupId=g1',
    })
    expect(rankMessage('Firma', 'g1', 2, 1)?.title).toContain('liderança')
  })

  it('deadline: hours left and whether there is a bet', () => {
    const deadline = new Date(NOW.getTime() + 5 * HOUR)
    expect(deadlineMessage('Firma', 'g1', deadline, NOW, false)).toMatchObject({
      title: expect.stringContaining('em 5 horas'),
      body: expect.stringContaining('você ainda não apostou'),
    })
    expect(deadlineMessage('Firma', 'g1', deadline, NOW, true).body).toContain(
      'ajustar sua aposta'
    )
  })

  it('kamikaze: compares names without accents/case', () => {
    expect(kamikazeStatus({ team: 'sao paulo', position: 3 }, table)).toEqual({
      onTarget: true,
      currentPosition: 3,
    })
    expect(kamikazeStatus({ team: 'Flamengo', position: 1 }, table)).toEqual({
      onTarget: false,
      currentPosition: 2,
    })
  })
})

describe('runNotificationJob', () => {
  const group = (id: string, kamikaze = false) => ({
    groupId: id,
    kamikazeRuleEnabled: kamikaze,
    group: { name: `Grupo ${id}` },
  })
  const member = (userId: string, groupId: string, status = 'APPROVED') => ({
    userId,
    groupId,
    requestStatus: { status },
  })
  const state = (userId: string, key: string, value: unknown) => ({
    userId,
    key,
    value,
  })
  const sentTo = () =>
    mocks.sendPushToUsers.mock.calls[0][0] as {
      userId: string
      payload: { title: string }
    }[]

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.isPushConfigured.mockReturnValue(true)
    mocks.getActiveSeason.mockResolvedValue({ year: 2027, status: 'LOCKED' })
    mocks.getStandings.mockResolvedValue(table)
    mocks.sendPushToUsers.mockResolvedValue({ sent: 0, removed: 0, failed: 0 })
    mocks.prisma.notificationState.findMany.mockResolvedValue([])
    mocks.prisma.bet.findMany.mockResolvedValue([])
    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([])
    mocks.prisma.notificationState.upsert.mockImplementation((args) => args)
  })

  it('is off without VAPID keys', async () => {
    mocks.isPushConfigured.mockReturnValue(false)
    await expect(runNotificationJob(NOW)).resolves.toMatchObject({
      skipped: 'not-configured',
    })
    expect(mocks.prisma.groupSeason.findMany).not.toHaveBeenCalled()
  })

  it('reminds of a deadline within 24h once (pending members too)', async () => {
    mocks.prisma.groupSeason.findMany.mockResolvedValue([group('g1')])
    const deadline = new Date(NOW.getTime() + 6 * HOUR)
    mocks.getDeadlinesByGroup.mockResolvedValue(new Map([['g1', deadline]]))
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([
      member('u1', 'g1'),
      member('u2', 'g1', 'PENDING'),
      member('u3', 'g1'),
    ])
    mocks.prisma.bet.findMany.mockResolvedValue([
      { userId: 'u1', groupId: 'g1' },
    ])
    // u3 was already reminded of this same deadline.
    mocks.prisma.notificationState.findMany.mockResolvedValue([
      state('u3', 'deadline:g1:2027', { deadlineAt: deadline.toISOString() }),
    ])

    const report = await runNotificationJob(NOW)

    expect(report.deadline).toBe(2)
    expect(sentTo().map((message) => message.userId)).toEqual(['u1', 'u2'])
    expect(mocks.prisma.notificationState.upsert).toHaveBeenCalledTimes(2)
    expect(mocks.getLeaderboard).not.toHaveBeenCalled()
  })

  it('ignores deadlines further than 24h away', async () => {
    mocks.prisma.groupSeason.findMany.mockResolvedValue([group('g1')])
    mocks.getDeadlinesByGroup.mockResolvedValue(
      new Map([['g1', new Date(NOW.getTime() + 30 * HOUR)]])
    )
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([member('u1', 'g1')])

    const report = await runNotificationJob(NOW)
    expect(report.deadline).toBe(0)
    expect(sentTo()).toEqual([])
  })

  it('rank: first run records silently, later runs notify a rise', async () => {
    mocks.prisma.groupSeason.findMany.mockResolvedValue([group('g1')])
    mocks.getDeadlinesByGroup.mockResolvedValue(
      new Map([['g1', new Date(NOW.getTime() - HOUR)]])
    )
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([
      member('u1', 'g1'),
      member('u2', 'g1'),
      member('u3', 'g1', 'PENDING'),
    ])
    mocks.getLeaderboard.mockResolvedValue([
      { userId: 'u1', position: 1 },
      { userId: 'u2', position: 2 },
      { userId: 'u3', position: 3 },
    ])
    mocks.prisma.notificationState.findMany.mockResolvedValue([
      state('u1', 'rank:g1:2027', { position: 4 }), // went up 3
    ])

    const report = await runNotificationJob(NOW)

    expect(report.rank).toBe(1)
    expect(sentTo()).toEqual([
      expect.objectContaining({
        userId: 'u1',
        payload: expect.objectContaining({
          title: '🏆 Você assumiu a liderança!',
        }),
      }),
    ])
    // u2 recorded for the next run; the pending u3 is not ranked.
    const saved = mocks.prisma.notificationState.upsert.mock.calls.map(
      ([args]) => args.where.userId_key
    )
    expect(saved).toEqual([
      { userId: 'u1', key: 'rank:g1:2027' },
      { userId: 'u2', key: 'rank:g1:2027' },
    ])
  })

  it('rank: nothing while the bets are not revealed or there is no table', async () => {
    mocks.prisma.groupSeason.findMany.mockResolvedValue([group('g1')])
    mocks.getDeadlinesByGroup.mockResolvedValue(
      new Map([['g1', new Date(NOW.getTime() - HOUR)]])
    )
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([member('u1', 'g1')])
    mocks.getStandings.mockResolvedValue([])

    await runNotificationJob(NOW)
    expect(mocks.getLeaderboard).not.toHaveBeenCalled()
  })

  it('kamikaze: notifies only when the team leaves the chosen spot', async () => {
    mocks.prisma.groupSeason.findMany.mockResolvedValue([group('g1', true)])
    mocks.getDeadlinesByGroup.mockResolvedValue(
      new Map([['g1', new Date(NOW.getTime() - HOUR)]])
    )
    mocks.prisma.userBetGroup.findMany.mockResolvedValue([
      member('u1', 'g1'),
      member('u2', 'g1'),
      member('u3', 'g1'),
    ])
    mocks.getLeaderboard.mockResolvedValue([])
    mocks.prisma.betSpecialPick.findMany.mockResolvedValue([
      // was on target, now Flamengo is 2nd: at risk
      { userId: 'u1', groupId: 'g1', team: 'Flamengo', position: 1 },
      // never seen before and off target: recorded, no alarm
      { userId: 'u2', groupId: 'g1', team: 'Flamengo', position: 5 },
      // still on target
      { userId: 'u3', groupId: 'g1', team: 'Palmeiras', position: 1 },
    ])
    mocks.prisma.notificationState.findMany.mockResolvedValue([
      state('u1', 'kamikaze:g1:2027', { onTarget: true }),
      state('u3', 'kamikaze:g1:2027', { onTarget: true }),
    ])

    const report = await runNotificationJob(NOW)

    expect(report.kamikaze).toBe(1)
    expect(sentTo()).toEqual([
      expect.objectContaining({
        userId: 'u1',
        payload: expect.objectContaining({
          title: '💣 Seu Kamikaze está em risco',
          body: expect.stringContaining(
            'Flamengo saiu da 1ª posição (agora está em 2º)'
          ),
        }),
      }),
    ])
  })
})
