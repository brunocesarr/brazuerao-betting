import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tx, prismaMock } = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    season: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    groupSeason: { findMany: vi.fn(), createMany: vi.fn() },
  }
  const prismaMock = {
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    season: { findFirst: vi.fn(), findUnique: vi.fn() },
  }
  return { tx, prismaMock }
})

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/repositories/group-season.repository', async (importOriginal) => ({
  // The pure settings helpers stay real.
  ...(await importOriginal<
    typeof import('@/repositories/group-season.repository')
  >()),
  buildRulesSnapshots: vi.fn(async () => new Map()),
  mirrorLegacyDeadlines: vi.fn(async () => undefined),
  repairLegacyDeadlineDrift: vi.fn(async () => 0),
}))

import { getWritableSeasonYear, SeasonClosedError } from '@/lib/season'
import { openSeasonIfDue, rolloverSeason } from '@/lib/season-lifecycle'
import { currentYearInBrazil, isSeasonYearStarted } from '@/lib/timezone'

const DEC_13_2026 = new Date('2026-12-13T15:00:00Z')
const LAST_SECOND_2026_BRT = new Date('2027-01-01T02:59:59Z')
const JAN_1_2027_BRT = new Date('2027-01-01T03:00:00Z')

const season = (year: number, status: string) => ({
  year,
  status,
  betsCloseAt: new Date(`${year}-01-28T20:59:59Z`),
})

/** 2026 FINISHED with two groups; `next` is the 2027 row (or null). */
function mockRollover(next: ReturnType<typeof season> | null) {
  tx.season.findUnique.mockImplementation(async ({ where }) =>
    where.year === 2026 ? season(2026, 'FINISHED') : next
  )
  tx.groupSeason.findMany.mockImplementation(async ({ where }) =>
    where.year === 2026 ? [{ groupId: 'g1' }, { groupId: 'g2' }] : []
  )
  tx.season.create.mockImplementation(async ({ data }) => ({ ...data }))
  tx.season.update.mockImplementation(async ({ data }) => ({
    ...next,
    ...data,
  }))
  tx.groupSeason.createMany.mockImplementation(async ({ data }) => ({
    count: data.length,
  }))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('timezone: season year gate', () => {
  it('uses the Brasília calendar year, not UTC', () => {
    expect(currentYearInBrazil(new Date('2027-01-01T01:00:00Z'))).toBe(2026)
    expect(currentYearInBrazil(JAN_1_2027_BRT)).toBe(2027)
  })

  it('2027 season only starts at 2027-01-01 00:00 BRT', () => {
    expect(isSeasonYearStarted(2027, DEC_13_2026)).toBe(false)
    expect(isSeasonYearStarted(2027, LAST_SECOND_2026_BRT)).toBe(false)
    expect(isSeasonYearStarted(2027, JAN_1_2027_BRT)).toBe(true)
  })
})

describe('rolloverSeason', () => {
  it('in December creates the next season UPCOMING and carries groups', async () => {
    mockRollover(null)
    const result = await rolloverSeason(2026, { now: DEC_13_2026 })

    expect(tx.season.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ year: 2027, status: 'UPCOMING' }),
    })
    expect(result).toMatchObject({
      year: 2027,
      status: 'UPCOMING',
      seasonCreated: true,
      groupsCarriedOver: 2,
    })
  })

  it('carries each group extra-rule settings over to the new season', async () => {
    mockRollover(null)
    tx.groupSeason.findMany.mockImplementation(async ({ where }) =>
      where.year === 2026
        ? [
            {
              groupId: 'g1',
              bonusRuleEnabled: true,
              kamikazeRuleEnabled: true,
              bonusPoints: 5,
              kamikazeMultiplier: 4,
              kamikazePenalty: 2,
            },
            {
              groupId: 'g2',
              bonusRuleEnabled: false,
              kamikazeRuleEnabled: false,
              bonusPoints: null,
              kamikazeMultiplier: 3,
              kamikazePenalty: null,
            },
          ]
        : []
    )

    await rolloverSeason(2026, { now: DEC_13_2026 })

    const { data } = tx.groupSeason.createMany.mock.calls[0][0]
    expect(data[0]).toMatchObject({
      groupId: 'g1',
      bonusRuleEnabled: true,
      kamikazeRuleEnabled: true,
      bonusPoints: 5,
      kamikazeMultiplier: 4,
      kamikazePenalty: 2,
    })
    expect(data[1]).toMatchObject({
      groupId: 'g2',
      bonusRuleEnabled: false,
      kamikazeMultiplier: 3,
      bonusPoints: null,
      kamikazePenalty: null,
    })
  })

  it('from Jan 1 creates the next season OPEN', async () => {
    mockRollover(null)
    const result = await rolloverSeason(2026, { now: JAN_1_2027_BRT })

    expect(tx.season.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ year: 2027, status: 'OPEN' }),
    })
    expect(result.status).toBe('OPEN')
  })

  it('keeps an existing UPCOMING season closed before Jan 1', async () => {
    mockRollover(season(2027, 'UPCOMING'))
    const result = await rolloverSeason(2026, { now: LAST_SECOND_2026_BRT })

    expect(tx.season.update).not.toHaveBeenCalled()
    expect(result.status).toBe('UPCOMING')
  })

  it('opens an existing UPCOMING season from Jan 1', async () => {
    mockRollover(season(2027, 'UPCOMING'))
    const result = await rolloverSeason(2026, { now: JAN_1_2027_BRT })

    expect(tx.season.update).toHaveBeenCalledWith({
      where: { year: 2027 },
      data: expect.objectContaining({ status: 'OPEN' }),
    })
    expect(result.status).toBe('OPEN')
  })
})

describe('getWritableSeasonYear', () => {
  it('rejects bets on a season whose year has not started, even if OPEN', async () => {
    prismaMock.season.findFirst.mockImplementation(async (args) =>
      args?.where?.status === 'OPEN' ? season(2027, 'OPEN') : null
    )

    await expect(getWritableSeasonYear(DEC_13_2026)).rejects.toBeInstanceOf(
      SeasonClosedError
    )
    await expect(getWritableSeasonYear(JAN_1_2027_BRT)).resolves.toBe(2027)
  })
})

describe('openSeasonIfDue', () => {
  it('does nothing before Jan 1', async () => {
    const opened = await openSeasonIfDue(
      DEC_13_2026,
      season(2027, 'UPCOMING') as never
    )
    expect(opened).toBe(false)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it('opens the UPCOMING season from Jan 1 when the previous is FINISHED', async () => {
    prismaMock.season.findUnique.mockResolvedValue(season(2026, 'FINISHED'))
    mockRollover(season(2027, 'UPCOMING'))

    const opened = await openSeasonIfDue(
      JAN_1_2027_BRT,
      season(2027, 'UPCOMING') as never
    )
    expect(opened).toBe(true)
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
  })
})
