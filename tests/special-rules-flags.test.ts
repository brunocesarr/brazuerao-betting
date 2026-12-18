import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    groupSeason: { update: vi.fn() },
    betGroup: { update: vi.fn() },
  }
  return {
    tx,
    prisma: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    },
    ensureGroupSeason: vi.fn(),
    setGroupSeasonDeadline: vi.fn(),
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/season', () => ({
  getActiveSeason: vi.fn(),
  getActiveSeasonYear: vi.fn().mockResolvedValue(2026),
  SeasonClosedError: class SeasonClosedError extends Error {},
}))
vi.mock('@/lib/group-roles', () => ({
  assertGroupManager: vi.fn().mockResolvedValue({
    groupId: 'g1',
    userId: 'u1',
    roleGroupId: 'r1',
    requestStatusId: 's1',
  }),
  assertGroupOwner: vi.fn(),
  GroupForbiddenError: class GroupForbiddenError extends Error {},
  isGroupOwner: vi.fn().mockResolvedValue(true),
  ownsGroup: vi.fn(),
}))
vi.mock('@/repositories/group-season.repository', async () => {
  const actual = await vi.importActual<
    typeof import('@/repositories/group-season.repository')
  >('@/repositories/group-season.repository')
  return {
    ...actual,
    ensureGroupSeason: mocks.ensureGroupSeason,
    setGroupSeasonDeadline: mocks.setGroupSeasonDeadline,
  }
})

import {
  type SpecialRuleSettings,
  SpecialRulesLockedError,
} from '@/repositories/group-season.repository'
import { updateBetGroup } from '@/repositories/user-bet-group.repository'

const FUTURE = new Date(Date.now() + 86_400_000)
const PAST = new Date(Date.now() - 86_400_000)

const season = (overrides = {}) => ({
  id: 'gs1',
  deadlineAt: FUTURE,
  closedAt: null,
  bonusRuleEnabled: false,
  kamikazeRuleEnabled: false,
  bonusPoints: null,
  kamikazeMultiplier: 3,
  kamikazePenalty: null,
  ...overrides,
})

const edit = (special?: Partial<SpecialRuleSettings>) =>
  updateBetGroup('u1', 'g1', 'Bolão', undefined, true, FUTURE, false, special)

describe('updateBetGroup: extra rules are per season and lock at the deadline', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.clearAllMocks()
    mocks.tx.betGroup.update.mockResolvedValue({
      id: 'g1',
      name: 'Bolão',
      challenge: null,
      isPrivate: true,
      allowPublicViewing: false,
    })
    mocks.setGroupSeasonDeadline.mockImplementation(async () => season())
    // The write returns the row as stored: season defaults + what was sent.
    mocks.tx.groupSeason.update.mockImplementation(
      async ({ data }: { data: object }) => ({ ...season(), ...data })
    )
  })

  it('changes the flags before the deadline', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(season())
    const group = await edit({ bonus: true, kamikaze: true })

    expect(mocks.tx.groupSeason.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          bonusRuleEnabled: true,
          kamikazeRuleEnabled: true,
        }),
      })
    )
    expect(group).toMatchObject({
      bonusRuleEnabled: true,
      kamikazeRuleEnabled: true,
    })
  })

  it('rejects a change after the deadline', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(season({ deadlineAt: PAST }))
    await expect(edit({ bonus: true, kamikaze: false })).rejects.toBeInstanceOf(
      SpecialRulesLockedError
    )
    expect(mocks.tx.groupSeason.update).not.toHaveBeenCalled()
  })

  it('rejects a change once the season is closed', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(season({ closedAt: new Date() }))
    await expect(edit({ bonus: true, kamikaze: false })).rejects.toBeInstanceOf(
      SpecialRulesLockedError
    )
  })

  it('re-sending the same flags after the deadline is not a change', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(
      season({ deadlineAt: PAST, bonusRuleEnabled: true })
    )
    const group = await edit({ bonus: true, kamikaze: false })
    expect(mocks.tx.groupSeason.update).not.toHaveBeenCalled()
    expect(group).toMatchObject({
      bonusRuleEnabled: true,
      kamikazeRuleEnabled: false,
    })
  })

  it('leaves the flags alone when none are sent', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(
      season({ deadlineAt: PAST, kamikazeRuleEnabled: true })
    )
    const group = await edit(undefined)
    expect(mocks.tx.groupSeason.update).not.toHaveBeenCalled()
    expect(group.kamikazeRuleEnabled).toBe(true)
  })

  describe('customization (multiplier, penalty, bonus points)', () => {
    it('saves new values before the deadline and returns them', async () => {
      mocks.ensureGroupSeason.mockResolvedValue(
        season({ kamikazeRuleEnabled: true })
      )
      const group = await edit({
        kamikazeMultiplier: 5,
        kamikazePenalty: 2,
        bonusPoints: 7,
      })

      expect(mocks.tx.groupSeason.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            kamikazeMultiplier: 5,
            kamikazePenalty: 2,
            bonusPoints: 7,
            // not sent: stays as it was
            kamikazeRuleEnabled: true,
          }),
        })
      )
      expect(group).toMatchObject({
        kamikazeMultiplier: 5,
        kamikazePenalty: 2,
        bonusPoints: 7,
        kamikazeRuleEnabled: true,
      })
    })

    it('is locked after the deadline like the on/off switches', async () => {
      mocks.ensureGroupSeason.mockResolvedValue(season({ deadlineAt: PAST }))
      await expect(edit({ kamikazeMultiplier: 4 })).rejects.toBeInstanceOf(
        SpecialRulesLockedError
      )
      expect(mocks.tx.groupSeason.update).not.toHaveBeenCalled()
    })

    it('re-sending the stored values after the deadline is not a change', async () => {
      mocks.ensureGroupSeason.mockResolvedValue(
        season({ deadlineAt: PAST, kamikazeMultiplier: 4, kamikazePenalty: 6 })
      )
      const group = await edit({ kamikazeMultiplier: 4, kamikazePenalty: 6 })
      expect(mocks.tx.groupSeason.update).not.toHaveBeenCalled()
      expect(group).toMatchObject({ kamikazeMultiplier: 4, kamikazePenalty: 6 })
    })

    it('null points mean automatic and can be restored', async () => {
      mocks.ensureGroupSeason.mockResolvedValue(
        season({ kamikazePenalty: 9, bonusPoints: 8 })
      )
      const group = await edit({ kamikazePenalty: null, bonusPoints: null })
      expect(group).toMatchObject({ kamikazePenalty: null, bonusPoints: null })
    })
  })
})
