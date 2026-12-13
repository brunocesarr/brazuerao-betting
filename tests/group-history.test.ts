import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), groupBy: vi.fn() }))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    groupSeason: { findMany: mocks.findMany },
    bet: { groupBy: mocks.groupBy },
  },
}))

import { getGroupHistory } from '@/repositories/group-season.repository'

const result = (username: string, position: number, totalScore: number) => ({
  userId: username.toLowerCase(),
  username,
  position,
  totalScore,
})

const season = (
  year: number,
  results: ReturnType<typeof result>[],
  closed = true
) => ({
  year,
  deadlineAt: new Date(`${year}-01-28T20:59:59Z`),
  closedAt: closed ? new Date(`${year}-12-10T12:00:00Z`) : null,
  season: { status: closed ? 'FINISHED' : 'OPEN' },
  results,
})

const names = (people: { username: string }[]) => people.map((p) => p.username)

describe('getGroupHistory: campeões e pagadores', () => {
  beforeEach(() => {
    mocks.groupBy.mockResolvedValue([{ season: 2026, _count: { _all: 7 } }])
  })

  it('2024: campeão e último colocado (empate no meio não importa)', async () => {
    mocks.findMany.mockResolvedValue([
      season(2024, [
        result('Anderson', 1, 16),
        result('Dedé', 2, 15),
        result('Lucas', 2, 15),
        result('Diego', 4, 15),
        result('Ailton', 5, 14),
      ]),
    ])

    const [entry] = await getGroupHistory('g1', 'ailton')

    expect(names(entry.winners)).toEqual(['Anderson'])
    expect(entry.payers).toEqual([
      { userId: 'ailton', username: 'Ailton', totalScore: 14 },
    ])
    expect(entry.me).toEqual({ position: 5, totalScore: 14 })
  })

  it('empate na última posição: todos pagam', async () => {
    mocks.findMany.mockResolvedValue([
      season(2023, [
        result('A', 1, 20),
        result('B', 2, 15),
        result('C', 3, 10),
        result('D', 3, 10),
      ]),
    ])
    const [entry] = await getGroupHistory('g1')
    expect(names(entry.payers)).toEqual(['C', 'D'])
  })

  it('sem último colocado: todos empatados em 1º, ou um participante só', async () => {
    mocks.findMany.mockResolvedValue([
      season(2025, [result('A', 1, 18), result('B', 1, 18)]),
      season(2024, [result('A', 1, 18)]),
    ])
    const [allTied, single] = await getGroupHistory('g1')
    expect(names(allTied.winners)).toEqual(['A', 'B'])
    expect(allTied.payers).toEqual([])
    expect(single.payers).toEqual([])
  })

  it('temporada aberta: sem campeão nem pagador; participantes pelas apostas', async () => {
    mocks.findMany.mockResolvedValue([season(2026, [], false)])
    const [entry] = await getGroupHistory('g1')
    expect(entry).toMatchObject({
      closed: false,
      participants: 7,
      winners: [],
      payers: [],
    })
  })
})
