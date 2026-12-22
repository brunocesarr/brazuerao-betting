import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prisma: {
    userBetGroup: { findUnique: vi.fn(), update: vi.fn() },
    betGroup: { findUnique: vi.fn() },
    requestStatus: { findMany: vi.fn() },
  },
  updateGroupIdForDefaultUserBet: vi.fn(),
  getWritableSeasonYear: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/group-roles', () => ({
  assertGroupManager: vi.fn().mockResolvedValue({}),
  GroupForbiddenError: class GroupForbiddenError extends Error {},
  isGroupOwner: vi.fn().mockResolvedValue(true),
  isManagerRole: (role: string) => role === 'ADMIN' || role === 'ROOT',
}))
vi.mock('@/lib/season', () => ({
  getWritableSeasonYear: mocks.getWritableSeasonYear,
  SeasonClosedError: class SeasonClosedError extends Error {},
}))
vi.mock('@/repositories/user-bet-group.repository', () => ({
  unfollowBetGroup: vi.fn(),
}))
vi.mock('@/repositories/user.repository', () => ({
  getUserById: vi.fn().mockResolvedValue({ name: 'Ana', email: 'a@x.com' }),
}))
vi.mock('@/repositories/user-bet.repository', async () => {
  const actual = await vi.importActual<
    typeof import('@/repositories/user-bet.repository')
  >('@/repositories/user-bet.repository')
  return {
    BetDeadlineError: actual.BetDeadlineError,
    DefaultBetNotFoundError: actual.DefaultBetNotFoundError,
    updateGroupIdForDefaultUserBet: mocks.updateGroupIdForDefaultUserBet,
  }
})

import { updateRequestStatus } from '@/repositories/request-status.repository'
import { DefaultBetNotFoundError } from '@/repositories/user-bet.repository'

describe('updateRequestStatus: approval', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      roleGroup: { name: 'USER' },
    })
    mocks.prisma.betGroup.findUnique.mockResolvedValue({ createdById: 'admin' })
    mocks.prisma.requestStatus.findMany.mockResolvedValue([
      { id: 'st-approved', status: 'APPROVED' },
      { id: 'st-pending', status: 'PENDING' },
      { id: 'st-rejected', status: 'REJECTED' },
    ])
    mocks.prisma.userBetGroup.update.mockResolvedValue({
      groupId: 'g1',
      userId: 'member',
      requestStatusId: 'st-approved',
      createdAt: new Date(),
    })
    mocks.getWritableSeasonYear.mockResolvedValue(2027)
  })

  it("moves the APPROVED member's default bet, never the admin's", async () => {
    await updateRequestStatus('admin', 'member', 'g1', 'st-approved')
    expect(mocks.updateGroupIdForDefaultUserBet).toHaveBeenCalledWith(
      'member',
      'g1',
      2027
    )
  })

  it('does not touch bets when the request goes back to pending', async () => {
    await updateRequestStatus('admin', 'member', 'g1', 'st-pending')
    expect(mocks.updateGroupIdForDefaultUserBet).not.toHaveBeenCalled()
  })

  it('approves even when the member has no default bet', async () => {
    mocks.updateGroupIdForDefaultUserBet.mockRejectedValue(
      new DefaultBetNotFoundError()
    )
    await expect(
      updateRequestStatus('admin', 'member', 'g1', 'st-approved')
    ).resolves.toMatchObject({ userId: 'member' })
  })

  it('approves even when moving the bet fails unexpectedly', async () => {
    mocks.updateGroupIdForDefaultUserBet.mockRejectedValue(new Error('boom'))
    await expect(
      updateRequestStatus('admin', 'member', 'g1', 'st-approved')
    ).resolves.toMatchObject({ userId: 'member' })
  })
})
