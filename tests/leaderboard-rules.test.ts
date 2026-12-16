import { RuleTypeEnum } from '@/constants/constants'
import { type RuleBet } from '@/types/domain'
import { mergeSeasonRule } from '@/utils/leaderboard.utils'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  canViewGroup: vi.fn(),
  getGroupSeasonRules: vi.fn(),
}))

vi.mock('next-auth', () => ({
  getServerSession: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/group-access', () => ({ canViewGroup: mocks.canViewGroup }))
vi.mock('@/lib/season', () => ({
  resolveSeasonYear: vi.fn(async (param: string | null) =>
    Number(param ?? 2026)
  ),
}))
vi.mock('@/repositories/group-season.repository', () => ({
  getGroupSeasonRules: mocks.getGroupSeasonRules,
}))

import { GET } from '@/app/api/leaderboard/[groupId]/rules/route'

const TYPES: Record<string, string> = {
  champion: RuleTypeEnum.champion,
  position: RuleTypeEnum.position,
  zone: RuleTypeEnum.zone,
}
const ruleById = (id: string) =>
  TYPES[id] ? { ruleType: TYPES[id] } : undefined

describe('mergeSeasonRule', () => {
  const current = {
    id: 'champion',
    ruleType: RuleTypeEnum.champion,
    description: 'Acerto do campeão',
    points: 3,
    priority: 1,
    isDefault: true,
    isActive: true,
    createdAt: new Date('2026-01-01'),
  } as RuleBet

  it('pontos do ano prevalecem; o resto vem da regra atual', () => {
    const merged = mergeSeasonRule(current, { ...current, points: 5 })
    expect(merged).toMatchObject({
      points: 5,
      isDefault: true,
      description: 'Acerto do campeão',
    })
    expect(current.points).toBe(3)
  })

  it('sem regra do ano: a atual; regra só do ano: completada', () => {
    expect(mergeSeasonRule(current, undefined)).toBe(current)
    expect(
      mergeSeasonRule(undefined, {
        id: 'old',
        ruleType: RuleTypeEnum.zone,
        description: 'Zona',
        points: 1,
        priority: 3,
      })
    ).toMatchObject({ id: 'old', points: 1, isActive: true, isDefault: false })
  })
})

describe('GET /api/leaderboard/[groupId]/rules', () => {
  const call = (season?: string) =>
    GET(
      new NextRequest(
        `http://localhost/api/leaderboard/g1/rules${season ? `?season=${season}` : ''}`
      ),
      { params: Promise.resolve({ groupId: 'g1' }) }
    )

  beforeEach(() => {
    mocks.canViewGroup.mockResolvedValue(true)
    mocks.getGroupSeasonRules.mockResolvedValue([
      {
        id: 'zone',
        ruleType: RuleTypeEnum.zone,
        description: 'Zona',
        points: 1,
        priority: 3,
        ranges: [{ rangeStart: 1, rangeEnd: 4 }],
        isActive: true,
        createdAt: new Date(),
      },
      {
        id: 'champion',
        ruleType: RuleTypeEnum.champion,
        description: 'Campeão',
        points: 5,
        priority: 1,
        isActive: true,
        createdAt: new Date(),
      },
    ])
  })

  it('devolve as regras do ano, em ordem de prioridade', async () => {
    const response = await call('2025')
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(mocks.getGroupSeasonRules).toHaveBeenCalledWith('g1', 2025)
    expect(body.year).toBe(2025)
    expect(
      body.rules.map((r: { id: string; points: number }) => [r.id, r.points])
    ).toEqual([
      ['champion', 5],
      ['zone', 1],
    ])
    expect(body.rules[1].ranges).toEqual([{ rangeStart: 1, rangeEnd: 4 }])
  })

  it('sem acesso ao grupo: 404', async () => {
    mocks.canViewGroup.mockResolvedValue(false)
    const response = await call('2025')
    expect(response.status).toBe(404)
    expect(mocks.getGroupSeasonRules).not.toHaveBeenCalled()
  })
})
