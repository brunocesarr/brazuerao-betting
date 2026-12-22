import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prisma: {
    roleGroup: { findFirstOrThrow: vi.fn() },
    requestStatus: { findFirstOrThrow: vi.fn() },
    betGroup: { findUnique: vi.fn(), findFirstOrThrow: vi.fn() },
    userBetGroup: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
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
  buildInviteUrl,
  buildWhatsAppUrl,
  generateInviteCode,
  isValidInviteCode,
} from '@/lib/group-invite'
import {
  InviteNotFoundError,
  InviteRejectedError,
  joinBetGroup,
  joinByInviteCode,
  MembershipRejectedError,
  unfollowBetGroup,
} from '@/repositories/user-bet-group.repository'

describe('invite code helpers', () => {
  it('generates unique url-safe 16-char codes', () => {
    const codes = new Set(Array.from({ length: 200 }, generateInviteCode))
    expect(codes.size).toBe(200)
    for (const code of codes) expect(isValidInviteCode(code)).toBe(true)
  })

  it('rejects malformed codes', () => {
    expect(isValidInviteCode('short')).toBe(false)
    expect(isValidInviteCode('a'.repeat(17))).toBe(false)
    expect(isValidInviteCode('../../etc/passwd!!!')).toBe(false)
  })

  it('builds the link and the WhatsApp url', () => {
    expect(buildInviteUrl('https://x.app/', 'abc')).toBe(
      'https://x.app/join/abc'
    )
    expect(buildWhatsAppUrl('oi & tchau')).toBe(
      'https://wa.me/?text=oi%20%26%20tchau'
    )
  })
})

describe('joinByInviteCode', () => {
  const code = 'A'.repeat(16)

  beforeEach(() => {
    mocks.prisma.roleGroup.findFirstOrThrow.mockResolvedValue({ id: 'r-user' })
    mocks.prisma.requestStatus.findFirstOrThrow.mockResolvedValue({
      id: 'st-approved',
    })
    mocks.prisma.betGroup.findUnique.mockResolvedValue({ id: 'g1', name: 'G' })
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue(null)
  })

  it('unknown or malformed code', async () => {
    await expect(joinByInviteCode('u1', 'bad')).rejects.toBeInstanceOf(
      InviteNotFoundError
    )
    mocks.prisma.betGroup.findUnique.mockResolvedValue(null)
    await expect(joinByInviteCode('u1', code)).rejects.toBeInstanceOf(
      InviteNotFoundError
    )
  })

  it('new member is approved right away as USER', async () => {
    await joinByInviteCode('u1', code)
    expect(mocks.prisma.userBetGroup.create).toHaveBeenCalledWith({
      data: {
        groupId: 'g1',
        userId: 'u1',
        requestStatusId: 'st-approved',
        roleGroupId: 'r-user',
      },
    })
  })

  it('upgrades a pending request', async () => {
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      requestStatus: { status: 'PENDING' },
    })
    await joinByInviteCode('u1', code)
    expect(mocks.prisma.userBetGroup.update).toHaveBeenCalled()
    expect(mocks.prisma.userBetGroup.create).not.toHaveBeenCalled()
  })

  it('a rejected member is not let back in', async () => {
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      requestStatus: { status: 'REJECTED' },
    })
    await expect(joinByInviteCode('u1', code)).rejects.toBeInstanceOf(
      InviteRejectedError
    )
    expect(mocks.prisma.userBetGroup.update).not.toHaveBeenCalled()
  })

  it('already approved member is a no-op (keeps ADMIN role)', async () => {
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      requestStatus: { status: 'APPROVED' },
    })
    await expect(joinByInviteCode('u1', code)).resolves.toEqual({
      groupId: 'g1',
      name: 'G',
    })
    expect(mocks.prisma.userBetGroup.create).not.toHaveBeenCalled()
    expect(mocks.prisma.userBetGroup.update).not.toHaveBeenCalled()
  })
})

describe('rejected users stay blocked', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.prisma.betGroup.findFirstOrThrow.mockResolvedValue({
      id: 'g1',
      name: 'Bolão',
    })
    mocks.prisma.roleGroup.findFirstOrThrow.mockResolvedValue({ id: 'r-user' })
    mocks.prisma.requestStatus.findFirstOrThrow.mockResolvedValue({
      id: 'st-pending',
    })
  })

  it('cannot ask to join again', async () => {
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      userId: 'u1',
      requestStatus: { status: 'REJECTED' },
    })
    await expect(joinBetGroup('u1', 'g1')).rejects.toBeInstanceOf(
      MembershipRejectedError
    )
    expect(mocks.prisma.userBetGroup.create).not.toHaveBeenCalled()
  })

  it('a second click on "join" returns the request already made', async () => {
    mocks.prisma.userBetGroup.findUnique.mockResolvedValue({
      userId: 'u1',
      roleGroupId: 'r-user',
      requestStatusId: 'st-pending',
      requestStatus: { status: 'PENDING' },
    })
    await expect(joinBetGroup('u1', 'g1')).resolves.toMatchObject({
      groupId: 'g1',
      requestStatusId: 'st-pending',
    })
    expect(mocks.prisma.userBetGroup.create).not.toHaveBeenCalled()
  })

  it('leaving never deletes a rejection', async () => {
    await unfollowBetGroup('u1', 'g1')
    expect(mocks.prisma.userBetGroup.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: 'u1',
        groupId: 'g1',
        requestStatus: { status: { not: 'REJECTED' } },
      },
    })
  })
})
