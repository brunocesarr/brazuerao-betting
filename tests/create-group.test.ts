import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    betGroup: { create: vi.fn() },
    scoringRuleBetGroup: { createMany: vi.fn() },
    userBetGroup: { create: vi.fn() },
  }
  const prisma = {
    roleGroup: { findFirstOrThrow: vi.fn() },
    requestStatus: { findFirstOrThrow: vi.fn() },
    betGroup: { create: vi.fn() },
    scoringRuleBetGroup: { create: vi.fn(), createMany: vi.fn() },
    userBetGroup: { create: vi.fn() },
    scoringRule: { findMany: vi.fn() },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  }
  return { tx, prisma, ensureGroupSeason: vi.fn() }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/season', () => ({
  getActiveSeason: vi.fn(),
  getActiveSeasonYear: vi.fn().mockResolvedValue(2026),
  SeasonClosedError: class SeasonClosedError extends Error {},
}))
vi.mock('@/repositories/group-season.repository', () => ({
  ensureGroupSeason: mocks.ensureGroupSeason,
  NO_SPECIAL_RULES: { bonus: false, kamikaze: false },
  setGroupSeasonDeadline: vi.fn(),
  SpecialRulesLockedError: class SpecialRulesLockedError extends Error {},
}))

import {
  createNewBetGroup,
  InvalidGroupRulesError,
} from '@/repositories/user-bet-group.repository'

const DEADLINE = new Date('2027-01-28T20:59:59.000Z')
const create = () =>
  createNewBetGroup('u1', 'Bolão', undefined, true, DEADLINE, false, [
    'r1',
    'r2',
    'r1',
  ])

describe('createNewBetGroup (#4)', () => {
  /** The repository logs before rethrowing; silenced here and asserted. */
  let errorLog: MockInstance<typeof console.error>

  beforeEach(() => {
    errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})

    mocks.prisma.roleGroup.findFirstOrThrow.mockResolvedValue({
      id: 'role-admin',
    })
    mocks.prisma.requestStatus.findFirstOrThrow.mockResolvedValue({
      id: 'st-approved',
    })
    mocks.tx.betGroup.create.mockResolvedValue({
      id: 'g1',
      name: 'Bolão',
      challenge: null,
      isPrivate: true,
      deadlineAt: DEADLINE,
      allowPublicViewing: false,
    })
    mocks.tx.userBetGroup.create.mockResolvedValue({
      userId: 'u1',
      roleGroupId: 'role-admin',
      requestStatusId: 'st-approved',
    })
    mocks.ensureGroupSeason.mockResolvedValue({})
    // r1 and r2 exist and are active; no default rule.
    mocks.prisma.scoringRule.findMany.mockImplementation(
      async ({ where }: { where: { id?: { in: string[] } } }) =>
        where.id
          ? where.id.in
              .filter((id) => ['r1', 'r2'].includes(id))
              .map((id) => ({ id }))
          : []
    )
  })

  it('writes group, rules, season and owner in one transaction', async () => {
    const group = await create()

    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1)
    expect(mocks.tx.betGroup.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ createdById: 'u1' }),
      })
    )
    expect(mocks.tx.scoringRuleBetGroup.createMany).toHaveBeenCalledWith({
      data: [
        { ruleId: 'r1', groupId: 'g1' },
        { ruleId: 'r2', groupId: 'g1' },
      ],
    })
    expect(mocks.ensureGroupSeason).toHaveBeenCalledWith(
      'g1',
      2026,
      DEADLINE,
      mocks.tx,
      { bonus: false, kamikaze: false }
    )
    expect(group.isOwner).toBe(true)
    expect(errorLog).not.toHaveBeenCalled()
  })

  it('links the rules before the season snapshot', async () => {
    await create()
    expect(
      mocks.tx.scoringRuleBetGroup.createMany.mock.invocationCallOrder[0]
    ).toBeLessThan(mocks.ensureGroupSeason.mock.invocationCallOrder[0])
  })

  it('if the owner link fails, logs, propagates the error and writes nothing outside the transaction', async () => {
    mocks.tx.userBetGroup.create.mockRejectedValueOnce(
      new Error('fk violation')
    )

    await expect(create()).rejects.toThrow('fk violation')
    expect(errorLog).toHaveBeenCalledWith(
      'Create group error:',
      expect.any(Error)
    )
    expect(mocks.prisma.betGroup.create).not.toHaveBeenCalled()
    expect(mocks.prisma.scoringRuleBetGroup.create).not.toHaveBeenCalled()
    expect(mocks.prisma.userBetGroup.create).not.toHaveBeenCalled()
  })

  it('always adds the default rules', async () => {
    mocks.prisma.scoringRule.findMany.mockImplementation(
      async ({ where }: { where: { id?: { in: string[] } } }) =>
        where.id ? [{ id: 'r1' }] : [{ id: 'default' }]
    )
    await createNewBetGroup('u1', 'Bolão', undefined, true, DEADLINE, false, [
      'r1',
    ])
    expect(mocks.tx.scoringRuleBetGroup.createMany).toHaveBeenCalledWith({
      data: [
        { ruleId: 'r1', groupId: 'g1' },
        { ruleId: 'default', groupId: 'g1' },
      ],
    })
  })

  it('rejects unknown or inactive rules before writing anything', async () => {
    await expect(
      createNewBetGroup('u1', 'Bolão', undefined, true, DEADLINE, false, [
        'r1',
        'inactive',
      ])
    ).rejects.toBeInstanceOf(InvalidGroupRulesError)
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled()
  })

  it('rejects a group that would end up with no rules', async () => {
    await expect(
      createNewBetGroup('u1', 'Bolão', undefined, true, DEADLINE, false, [])
    ).rejects.toBeInstanceOf(InvalidGroupRulesError)
  })
})
