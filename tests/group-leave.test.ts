import type * as GroupRoles from '@/lib/group-roles'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    userBetGroup: { findMany: vi.fn(), update: vi.fn(), delete: vi.fn() },
    betGroup: { update: vi.fn() },
  }
  return {
    tx,
    prisma: {
      roleGroup: { findFirstOrThrow: vi.fn() },
      betGroup: { findUniqueOrThrow: vi.fn(), delete: vi.fn() },
      userBetGroup: { deleteMany: vi.fn() },
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    },
    isGroupOwner: vi.fn(),
    assertGroupOwner: vi.fn(),
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/group-roles', async (importOriginal) => ({
  ...(await importOriginal<typeof GroupRoles>()),
  isGroupOwner: mocks.isGroupOwner,
  assertGroupOwner: mocks.assertGroupOwner,
}))
vi.mock('@/lib/season', () => ({
  getActiveSeason: vi.fn(),
  getActiveSeasonYear: vi.fn(),
  SeasonClosedError: class SeasonClosedError extends Error {},
}))
vi.mock('@/repositories/group-season.repository', () => ({
  ensureGroupSeason: vi.fn(),
  NO_SPECIAL_RULES: { bonus: false, kamikaze: false },
  setGroupSeasonDeadline: vi.fn(),
  SpecialRulesLockedError: class SpecialRulesLockedError extends Error {},
}))

import {
  deleteBetGroup,
  GroupNameMismatchError,
  leaveBetGroup,
  NoSuccessorError,
} from '@/repositories/user-bet-group.repository'

const member = (userId: string, role: string) => ({
  userId,
  roleGroup: { name: role },
})

describe('leaveBetGroup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.prisma.roleGroup.findFirstOrThrow.mockResolvedValue({ id: 'r-admin' })
  })

  it('a regular member just leaves', async () => {
    mocks.isGroupOwner.mockResolvedValue(false)
    await leaveBetGroup('u1', 'g1')
    expect(mocks.prisma.userBetGroup.deleteMany).toHaveBeenCalled()
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled()
  })

  it('the owner hands the group to the oldest admin', async () => {
    mocks.isGroupOwner.mockResolvedValue(true)
    mocks.tx.userBetGroup.findMany.mockResolvedValue([
      member('older-user', 'USER'),
      member('admin', 'ADMIN'),
    ])

    await expect(leaveBetGroup('owner', 'g1')).resolves.toEqual({
      newOwnerId: 'admin',
    })
    expect(mocks.tx.userBetGroup.update).not.toHaveBeenCalled()
    expect(mocks.tx.betGroup.update).toHaveBeenCalledWith({
      where: { id: 'g1' },
      data: { createdById: 'admin' },
    })
    expect(mocks.tx.userBetGroup.delete).toHaveBeenCalledWith({
      where: { groupId_userId: { groupId: 'g1', userId: 'owner' } },
    })
  })

  it('without admins, the oldest member is promoted and becomes owner', async () => {
    mocks.isGroupOwner.mockResolvedValue(true)
    mocks.tx.userBetGroup.findMany.mockResolvedValue([
      member('oldest', 'USER'),
      member('newer', 'USER'),
    ])

    await leaveBetGroup('owner', 'g1')
    expect(mocks.tx.userBetGroup.update).toHaveBeenCalledWith({
      where: { groupId_userId: { groupId: 'g1', userId: 'oldest' } },
      data: { roleGroupId: 'r-admin' },
    })
    expect(mocks.tx.betGroup.update).toHaveBeenCalledWith({
      where: { id: 'g1' },
      data: { createdById: 'oldest' },
    })
  })

  it('refuses when there is nobody to hand it to', async () => {
    mocks.isGroupOwner.mockResolvedValue(true)
    mocks.tx.userBetGroup.findMany.mockResolvedValue([])
    await expect(leaveBetGroup('owner', 'g1')).rejects.toBeInstanceOf(
      NoSuccessorError
    )
    expect(mocks.tx.userBetGroup.delete).not.toHaveBeenCalled()
  })
})

describe('deleteBetGroup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.prisma.betGroup.findUniqueOrThrow.mockResolvedValue({
      name: 'Bolão da Firma',
    })
  })

  it('requires the group name typed', async () => {
    await expect(
      deleteBetGroup('owner', 'g1', 'outro nome')
    ).rejects.toBeInstanceOf(GroupNameMismatchError)
    expect(mocks.prisma.betGroup.delete).not.toHaveBeenCalled()
  })

  it('deletes with the name, ignoring case and spaces', async () => {
    await deleteBetGroup('owner', 'g1', '  bolão da firma ')
    expect(mocks.assertGroupOwner).toHaveBeenCalledWith('owner', 'g1')
    expect(mocks.prisma.betGroup.delete).toHaveBeenCalledWith({
      where: { id: 'g1' },
    })
  })
})
