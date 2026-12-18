import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    userBetGroup: { findFirst: vi.fn() },
    betSpecialPick: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
      findMany: vi.fn(),
    },
    betSpecialPickContest: { deleteMany: vi.fn(), upsert: vi.fn() },
    groupSeason: { findUnique: vi.fn() },
  }
  return {
    tx,
    prisma: {
      ...tx,
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    },
    getGroupSeason: vi.fn(),
    assertGroupManager: vi.fn(),
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/repositories/group-season.repository', () => ({
  getGroupSeason: mocks.getGroupSeason,
}))
vi.mock('@/lib/group-roles', () => ({
  GroupForbiddenError: class GroupForbiddenError extends Error {},
  assertGroupManager: mocks.assertGroupManager,
}))

import { GroupForbiddenError } from '@/lib/group-roles'
import {
  contestSpecialPick,
  deleteSpecialPick,
  reviewSpecialPick,
  saveSpecialPick,
  SpecialPickAuditError,
  SpecialPickDeadlineError,
  SpecialRuleDisabledError,
} from '@/repositories/special-pick.repository'

const FUTURE = new Date(Date.now() + 86_400_000)
const PAST = new Date(Date.now() - 86_400_000)

const groupSeason = (overrides = {}) => ({
  deadlineAt: FUTURE,
  closedAt: null,
  bonusRuleEnabled: true,
  kamikazeRuleEnabled: true,
  ...overrides,
})

const input = {
  groupId: 'g1',
  kind: 'BONUS' as const,
  team: 'Flamengo',
  position: 1,
}

describe('special picks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.userBetGroup.findFirst.mockResolvedValue({ userId: 'u1' })
    mocks.getGroupSeason.mockResolvedValue(groupSeason())
    mocks.tx.betSpecialPick.findUnique.mockResolvedValue(null)
    mocks.tx.betSpecialPick.upsert.mockImplementation(async (a) => a.create)
  })

  describe('saveSpecialPick', () => {
    it('saves when the rule is on and the deadline is open', async () => {
      const pick = await saveSpecialPick('u1', 2026, input)
      expect(pick).toMatchObject({ userId: 'u1', team: 'Flamengo' })
    })

    it('rejects non-members and pending requests', async () => {
      mocks.tx.userBetGroup.findFirst.mockResolvedValue(null)
      await expect(saveSpecialPick('u1', 2026, input)).rejects.toBeInstanceOf(
        GroupForbiddenError
      )
    })

    it('rejects when that rule is off for the season', async () => {
      mocks.getGroupSeason.mockResolvedValue(
        groupSeason({ bonusRuleEnabled: false })
      )
      await expect(saveSpecialPick('u1', 2026, input)).rejects.toBeInstanceOf(
        SpecialRuleDisabledError
      )
      // kamikaze is independent of the bonus flag
      await expect(
        saveSpecialPick('u1', 2026, { ...input, kind: 'KAMIKAZE' })
      ).resolves.toBeDefined()
    })

    it('rejects a season without a group entry', async () => {
      mocks.getGroupSeason.mockResolvedValue(null)
      await expect(saveSpecialPick('u1', 2026, input)).rejects.toBeInstanceOf(
        SpecialRuleDisabledError
      )
    })

    it('rejects after the deadline and after the season closed', async () => {
      mocks.getGroupSeason.mockResolvedValue(groupSeason({ deadlineAt: PAST }))
      await expect(saveSpecialPick('u1', 2026, input)).rejects.toBeInstanceOf(
        SpecialPickDeadlineError
      )
      mocks.getGroupSeason.mockResolvedValue(
        groupSeason({ closedAt: new Date() })
      )
      await expect(saveSpecialPick('u1', 2026, input)).rejects.toBeInstanceOf(
        SpecialPickDeadlineError
      )
    })

    it('changing the team clears the contests and the denial', async () => {
      mocks.tx.betSpecialPick.findUnique.mockResolvedValue({
        id: 'p1',
        team: 'Palmeiras',
        position: 1,
      })
      mocks.tx.betSpecialPick.upsert.mockImplementation(async (a) => a.update)

      const pick = await saveSpecialPick('u1', 2026, input)

      expect(mocks.tx.betSpecialPickContest.deleteMany).toHaveBeenCalledWith({
        where: { pickId: 'p1' },
      })
      expect(pick).toMatchObject({ status: 'ACTIVE', denyNote: null })
    })

    it('re-saving the same pick keeps its contests', async () => {
      mocks.tx.betSpecialPick.findUnique.mockResolvedValue({
        id: 'p1',
        team: 'Flamengo',
        position: 1,
      })
      await saveSpecialPick('u1', 2026, input)
      expect(mocks.tx.betSpecialPickContest.deleteMany).not.toHaveBeenCalled()
    })
  })

  describe('deleteSpecialPick', () => {
    it('is locked after the deadline', async () => {
      mocks.getGroupSeason.mockResolvedValue(groupSeason({ deadlineAt: PAST }))
      await expect(
        deleteSpecialPick('u1', 2026, 'g1', 'KAMIKAZE')
      ).rejects.toBeInstanceOf(SpecialPickDeadlineError)
    })

    it('404s when there is nothing to remove', async () => {
      mocks.tx.betSpecialPick.deleteMany.mockResolvedValue({ count: 0 })
      await expect(
        deleteSpecialPick('u1', 2026, 'g1', 'KAMIKAZE')
      ).rejects.toMatchObject({ name: 'SpecialPickNotFoundError' })
    })
  })

  describe('audit', () => {
    const pick = (overrides = {}) => ({
      id: 'p1',
      userId: 'owner',
      groupId: 'g1',
      season: 2026,
      kind: 'BONUS',
      ...overrides,
    })

    beforeEach(() => {
      mocks.tx.betSpecialPick.findUnique.mockResolvedValue(pick())
      mocks.tx.groupSeason.findUnique.mockResolvedValue({
        closedAt: null,
        bonusRuleEnabled: true,
      })
      mocks.tx.betSpecialPickContest.upsert.mockResolvedValue({})
      mocks.tx.betSpecialPick.update.mockImplementation(async (a) => a.data)
    })

    it('a member can contest another member bonus pick', async () => {
      await contestSpecialPick('u2', 'p1', 'Torce pelo Remo')
      expect(mocks.tx.betSpecialPickContest.upsert).toHaveBeenCalled()
    })

    it('you cannot contest your own pick', async () => {
      await expect(
        contestSpecialPick('owner', 'p1', 'x y z')
      ).rejects.toBeInstanceOf(SpecialPickAuditError)
    })

    it('kamikaze picks are not audited', async () => {
      mocks.tx.betSpecialPick.findUnique.mockResolvedValue(
        pick({ kind: 'KAMIKAZE' })
      )
      await expect(
        contestSpecialPick('u2', 'p1', 'x y z')
      ).rejects.toBeInstanceOf(SpecialPickAuditError)
    })

    it('is blocked once the season is frozen', async () => {
      mocks.tx.groupSeason.findUnique.mockResolvedValue({
        closedAt: new Date(),
        bonusRuleEnabled: true,
      })
      await expect(
        reviewSpecialPick('admin', 'p1', 'DENY')
      ).rejects.toBeInstanceOf(SpecialPickAuditError)
    })

    it('only a group manager can deny, even after the deadline', async () => {
      mocks.getGroupSeason.mockResolvedValue(groupSeason({ deadlineAt: PAST }))
      mocks.assertGroupManager.mockRejectedValueOnce(new GroupForbiddenError())
      await expect(
        reviewSpecialPick('u2', 'p1', 'DENY')
      ).rejects.toBeInstanceOf(GroupForbiddenError)

      mocks.assertGroupManager.mockResolvedValueOnce({})
      const denied = await reviewSpecialPick(
        'admin',
        'p1',
        'DENY',
        'Torcedor do Remo'
      )
      expect(denied).toMatchObject({
        status: 'DENIED',
        deniedById: 'admin',
        denyNote: 'Torcedor do Remo',
      })
    })

    it('keeping a pick restores it and settles the contests', async () => {
      mocks.assertGroupManager.mockResolvedValue({})
      const kept = await reviewSpecialPick('admin', 'p1', 'KEEP')
      expect(kept).toMatchObject({ status: 'ACTIVE', denyNote: null })
      expect(mocks.tx.betSpecialPickContest.deleteMany).toHaveBeenCalledWith({
        where: { pickId: 'p1' },
      })
    })
  })
})
