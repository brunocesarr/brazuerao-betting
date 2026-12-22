import { RuleTypeEnum } from '@/constants/constants'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTable, TEAM_NAMES } from './fixtures'

const mocks = vi.hoisted(() => ({
  canViewGroup: vi.fn(),
  findMany: vi.fn(),
}))

vi.mock('next-auth', () => ({
  getServerSession: vi.fn().mockResolvedValue({ user: { id: 'ana' } }),
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/group-access', () => ({ canViewGroup: mocks.canViewGroup }))
vi.mock('@/lib/standings', () => ({ getStandings: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: { groupSeason: { findMany: mocks.findMany } },
}))

import { GET } from '@/app/api/groups/[groupId]/achievements/route'

const call = () =>
  GET(new NextRequest('http://localhost/api/groups/g1/achievements'), {
    params: Promise.resolve({ groupId: 'g1' }),
  })

describe('GET /api/groups/[groupId]/achievements', () => {
  beforeEach(() => mocks.canViewGroup.mockResolvedValue(true))

  it('sem acesso: 404, sem consultar o banco', async () => {
    mocks.canViewGroup.mockResolvedValue(false)
    const response = await call()
    expect(response.status).toBe(404)
    expect(mocks.findMany).not.toHaveBeenCalled()
  })

  it('só temporadas encerradas; usa a tabela do grupo antes da da temporada', async () => {
    const groupTable = buildTable([
      'Palmeiras',
      ...TEAM_NAMES.filter((t) => t !== 'Palmeiras'),
    ])
    mocks.findMany.mockResolvedValue([
      {
        year: 2025,
        rulesSnapshot: [{ id: 'c', ruleType: RuleTypeEnum.champion }],
        finalStandings: groupTable,
        season: { finalStandings: buildTable() },
        results: [
          {
            userId: 'ana',
            username: 'Ana',
            position: 1,
            totalScore: 30,
            score: [],
            predictions: ['Palmeiras', 'Flamengo'],
          },
          {
            userId: 'bia',
            username: 'Bia',
            position: 2,
            totalScore: 20,
            score: 'not-an-array',
            predictions: null,
          },
        ],
      },
    ])

    const response = await call()
    expect(response.status).toBe(200)
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { groupId: 'g1', closedAt: { not: null } },
      })
    )
    const body = await response.json()
    expect(body.groupId).toBe('g1')
    expect(body.years).toEqual([2025])
    expect(body.awards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ medal: 'champion', userId: 'ana' }),
        expect.objectContaining({
          medal: 'nostradamus',
          userId: 'ana',
          detail: 'Palmeiras',
        }),
        expect.objectContaining({ medal: 'lantern', userId: 'bia' }),
      ])
    )
    expect(body.hallOfFame[0]).toMatchObject({ userId: 'ana', titles: 1 })
  })
})
