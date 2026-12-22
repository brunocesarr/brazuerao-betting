import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    groupSeason: { update: vi.fn() },
    betGroup: { update: vi.fn(), findUniqueOrThrow: vi.fn() },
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

import { parseSecondHalfSettings } from '@/lib/second-half-settings'
import {
  SecondHalfSettingsError,
  updateBetGroup,
} from '@/repositories/user-bet-group.repository'
import { type SecondHalfSettings } from '@/utils/second-half.utils'

// Mid-season, so "a month from now" stays within the season year.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-06-01T12:00:00Z'))

const HOUR = 3_600_000
const at = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR)

/** Main deadline already passed (the usual moment to set it up). */
const MAIN = at(-24)

const season = (overrides = {}) => ({
  id: 'gs1',
  deadlineAt: MAIN,
  closedAt: null,
  bonusRuleEnabled: false,
  kamikazeRuleEnabled: false,
  bonusPoints: null,
  kamikazeMultiplier: 3,
  kamikazePenalty: null,
  secondHalfEnabled: false,
  secondHalfDeadlineAt: null,
  ...overrides,
})

const edit = (secondHalf?: Partial<SecondHalfSettings>, deadlineAt = MAIN) =>
  updateBetGroup(
    'u1',
    'g1',
    'Bolão',
    undefined,
    true,
    deadlineAt,
    false,
    undefined,
    secondHalf
  )

describe('updateBetGroup: second-half mini-bolão', () => {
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
    mocks.tx.betGroup.findUniqueOrThrow.mockResolvedValue({ deadlineAt: MAIN })
    mocks.tx.groupSeason.update.mockImplementation(
      async ({ data }: { data: object }) => ({ ...season(), ...data })
    )
  })

  it('turns it on after the main deadline (the extra rules are locked by then)', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(season())
    const deadlineAt = at(24 * 30)

    const group = await edit({ enabled: true, deadlineAt })

    expect(mocks.tx.groupSeason.update).toHaveBeenCalledWith({
      where: { id: 'gs1' },
      data: { secondHalfEnabled: true, secondHalfDeadlineAt: deadlineAt },
    })
    expect(group).toMatchObject({
      secondHalfEnabled: true,
      secondHalfDeadlineAt: deadlineAt,
    })
  })

  it('omitted fields leave it alone (no write)', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(
      season({ secondHalfEnabled: true, secondHalfDeadlineAt: at(48) })
    )
    const group = await edit(undefined)

    expect(mocks.tx.groupSeason.update).not.toHaveBeenCalled()
    expect(group.secondHalfEnabled).toBe(true)
  })

  it('rejects a deadline before the main one', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(season({ deadlineAt: at(72) }))

    await expect(
      edit({ enabled: true, deadlineAt: at(48) }, at(72))
    ).rejects.toMatchObject({ issue: 'DEADLINE_BEFORE_MAIN' })
    expect(mocks.tx.groupSeason.update).not.toHaveBeenCalled()
  })

  it('locks once its deadline passed: no change, not even turning it off', async () => {
    mocks.ensureGroupSeason.mockResolvedValue(
      season({ secondHalfEnabled: true, secondHalfDeadlineAt: at(-1) })
    )

    const attempt = edit({ enabled: false })
    await expect(attempt).rejects.toBeInstanceOf(SecondHalfSettingsError)
    await expect(attempt).rejects.toMatchObject({ issue: 'LOCKED' })
  })

  it('resending the same values when locked is fine (the form always sends them)', async () => {
    const deadlineAt = at(-1)
    mocks.ensureGroupSeason.mockResolvedValue(
      season({ secondHalfEnabled: true, secondHalfDeadlineAt: deadlineAt })
    )

    await expect(
      edit({ enabled: true, deadlineAt: new Date(deadlineAt.getTime() + 300) })
    ).resolves.toMatchObject({ secondHalfEnabled: true })
    expect(mocks.tx.groupSeason.update).not.toHaveBeenCalled()
  })

  it('moving the main deadline past the mini-bolão one is refused', async () => {
    const main = at(24)
    mocks.ensureGroupSeason.mockResolvedValue(
      season({
        deadlineAt: main,
        secondHalfEnabled: true,
        secondHalfDeadlineAt: at(48),
      })
    )
    mocks.setGroupSeasonDeadline.mockImplementation(async (_g, _y, d) =>
      season({ deadlineAt: d, secondHalfEnabled: true })
    )

    await expect(
      edit({ enabled: true, deadlineAt: at(48) }, at(96))
    ).rejects.toMatchObject({ issue: 'DEADLINE_BEFORE_MAIN' })
  })
})

describe('parseSecondHalfSettings', () => {
  it('nothing sent: undefined (leave the settings alone)', () => {
    expect(parseSecondHalfSettings({ name: 'x' })).toEqual({
      ok: true,
      settings: undefined,
    })
  })

  it('reads the flag and an ISO date; null clears the date', () => {
    expect(
      parseSecondHalfSettings({
        secondHalfEnabled: true,
        secondHalfDeadlineAt: '2026-07-31T23:59:00.000Z',
      })
    ).toEqual({
      ok: true,
      settings: {
        enabled: true,
        deadlineAt: new Date('2026-07-31T23:59:00.000Z'),
      },
    })
    expect(parseSecondHalfSettings({ secondHalfDeadlineAt: null })).toEqual({
      ok: true,
      settings: { deadlineAt: null },
    })
  })

  it('rejects a bad flag or date', () => {
    expect(parseSecondHalfSettings({ secondHalfEnabled: 'yes' }).ok).toBe(false)
    expect(
      parseSecondHalfSettings({ secondHalfDeadlineAt: 'not a date' }).ok
    ).toBe(false)
  })
})
