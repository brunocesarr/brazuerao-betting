import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    userBetGroup: { update: vi.fn() },
    groupSeason: { findMany: vi.fn() },
    bet: { deleteMany: vi.fn() },
    betSpecialPick: { deleteMany: vi.fn() },
    secondHalfBet: { deleteMany: vi.fn() },
  }
  return {
    tx,
    prisma: {
      userBetGroup: {
        findUnique: vi.fn(),
        update: vi.fn(),
        deleteMany: vi.fn(),
      },
      betGroup: { findUnique: vi.fn() },
      requestStatus: { findMany: vi.fn() },
      roleGroup: { findFirstOrThrow: vi.fn() },
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    },
    updateGroupIdForDefaultUserBet: vi.fn(),
    getWritableSeasonYear: vi.fn(),
    getGroupSeason: vi.fn(),
    getGroupDeadline: vi.fn(),
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/group-roles', () => ({
  assertGroupManager: vi.fn().mockResolvedValue({}),
  GroupForbiddenError: class GroupForbiddenError extends Error {},
  isGroupOwner: vi.fn().mockResolvedValue(true),
  isManagerRole: (role: string) => role === 'ADMIN' || role === 'ROOT',
}))
vi.mock('@/lib/season', () => ({
  getActiveSeasonYear: vi.fn().mockResolvedValue(2027),
  getWritableSeasonYear: mocks.getWritableSeasonYear,
  SeasonClosedError: class SeasonClosedError extends Error {},
}))
vi.mock('@/repositories/group-season.repository', () => ({
  getGroupSeason: mocks.getGroupSeason,
  getGroupDeadline: mocks.getGroupDeadline,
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

import {
  MemberLockedError,
  NotRejectedError,
  unblockMember,
  updateRequestStatus,
} from '@/repositories/request-status.repository'
import { DefaultBetNotFoundError } from '@/repositories/user-bet.repository'

describe('updateRequestStatus: approval', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      roleGroup: { name: 'USER' },
      requestStatus: { status: 'PENDING' },
    })
    mocks.prisma.roleGroup.findFirstOrThrow.mockResolvedValue({
      id: 'role-user',
    })
    mocks.getGroupSeason.mockResolvedValue({ closedAt: null })
    mocks.getGroupDeadline.mockResolvedValue(new Date(Date.now() + 86_400_000))
    mocks.tx.groupSeason.findMany.mockResolvedValue([{ year: 2027 }])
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

describe('updateRequestStatus: rejection and removal', () => {
  const approvedMember = () =>
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      roleGroup: { name: 'ADMIN' },
      requestStatus: { status: 'APPROVED' },
    })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      roleGroup: { name: 'USER' },
      requestStatus: { status: 'PENDING' },
    })
    mocks.prisma.betGroup.findUnique.mockResolvedValue({ createdById: 'admin' })
    mocks.prisma.requestStatus.findMany.mockResolvedValue([
      { id: 'st-approved', status: 'APPROVED' },
      { id: 'st-pending', status: 'PENDING' },
      { id: 'st-rejected', status: 'REJECTED' },
    ])
    mocks.prisma.roleGroup.findFirstOrThrow.mockResolvedValue({
      id: 'role-user',
    })
    mocks.getGroupSeason.mockResolvedValue({ closedAt: null })
    mocks.getGroupDeadline.mockResolvedValue(new Date(Date.now() + 86_400_000))
    mocks.tx.groupSeason.findMany.mockResolvedValue([{ year: 2027 }])
  })

  it('keeps the row as REJECTED (blocked) and drops role, bets and picks of open seasons', async () => {
    await updateRequestStatus('admin', 'member', 'g1', 'st-rejected')

    expect(mocks.tx.userBetGroup.update).toHaveBeenCalledWith({
      where: { groupId_userId: { groupId: 'g1', userId: 'member' } },
      data: { requestStatusId: 'st-rejected', roleGroupId: 'role-user' },
    })
    expect(mocks.prisma.userBetGroup.deleteMany).not.toHaveBeenCalled()
    expect(mocks.tx.bet.deleteMany).toHaveBeenCalledWith({
      where: { groupId: 'g1', userId: 'member', season: { in: [2027] } },
    })
    expect(mocks.tx.betSpecialPick.deleteMany).toHaveBeenCalled()
    expect(mocks.tx.secondHalfBet.deleteMany).toHaveBeenCalled()
  })

  it('refuses to remove an approved member after the deadline', async () => {
    approvedMember()
    mocks.getGroupDeadline.mockResolvedValue(new Date(Date.now() - 1000))

    await expect(
      updateRequestStatus('admin', 'member', 'g1', 'st-rejected')
    ).rejects.toBeInstanceOf(MemberLockedError)
    await expect(
      updateRequestStatus('admin', 'member', 'g1', 'st-pending')
    ).rejects.toBeInstanceOf(MemberLockedError)
    expect(mocks.tx.userBetGroup.update).not.toHaveBeenCalled()
  })

  it('allows it before the deadline and once the season is finalized', async () => {
    approvedMember()
    await expect(
      updateRequestStatus('admin', 'member', 'g1', 'st-rejected')
    ).resolves.toBeDefined()

    mocks.getGroupDeadline.mockResolvedValue(new Date(Date.now() - 1000))
    mocks.getGroupSeason.mockResolvedValue({ closedAt: new Date() })
    await expect(
      updateRequestStatus('admin', 'member', 'g1', 'st-rejected')
    ).resolves.toBeDefined()
  })

  it('still rejects pending requests after the deadline', async () => {
    mocks.getGroupDeadline.mockResolvedValue(new Date(Date.now() - 1000))
    await expect(
      updateRequestStatus('admin', 'member', 'g1', 'st-rejected')
    ).resolves.toBeDefined()
  })
})

describe('unblockMember', () => {
  beforeEach(() => vi.clearAllMocks())

  it('deletes only a REJECTED row', async () => {
    mocks.prisma.userBetGroup.deleteMany.mockResolvedValue({ count: 1 })
    await unblockMember('admin', 'member', 'g1')
    expect(mocks.prisma.userBetGroup.deleteMany).toHaveBeenCalledWith({
      where: {
        groupId: 'g1',
        userId: 'member',
        requestStatus: { status: 'REJECTED' },
      },
    })
  })

  it('fails when the user is not blocked', async () => {
    mocks.prisma.userBetGroup.deleteMany.mockResolvedValue({ count: 0 })
    await expect(unblockMember('admin', 'member', 'g1')).rejects.toBeInstanceOf(
      NotRejectedError
    )
  })
})
