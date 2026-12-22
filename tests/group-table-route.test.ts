import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTable } from './fixtures'

const mocks = vi.hoisted(() => ({
  canViewGroup: vi.fn(),
  findUnique: vi.fn(),
  getStandings: vi.fn(),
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
vi.mock('@/lib/prisma', () => ({
  prisma: { groupSeason: { findUnique: mocks.findUnique } },
}))
vi.mock('@/lib/standings', () => ({ getStandings: mocks.getStandings }))

import { GET } from '@/app/api/leaderboard/[groupId]/table/route'

const call = (season?: number) =>
  GET(
    new NextRequest(
      `http://localhost/api/leaderboard/g1/table${season ? `?season=${season}` : ''}`
    ),
    { params: Promise.resolve({ groupId: 'g1' }) }
  )

describe('GET /api/leaderboard/[groupId]/table', () => {
  beforeEach(() => {
    mocks.canViewGroup.mockResolvedValue(true)
    mocks.findUnique.mockResolvedValue(null)
  })

  it('sem acesso: 404, sem ler tabela', async () => {
    mocks.canViewGroup.mockResolvedValue(false)
    const response = await call()
    expect(response.status).toBe(404)
    expect(mocks.getStandings).not.toHaveBeenCalled()
  })

  it('temporada aberta: tabela ao vivo da temporada', async () => {
    const live = buildTable(['B', 'A'], 3)
    mocks.getStandings.mockResolvedValue(live)

    const response = await call(2026)
    expect(response.status).toBe(200)
    expect(mocks.getStandings).toHaveBeenCalledWith(2026)
    await expect(response.json()).resolves.toEqual({
      year: 2026,
      closed: false,
      table: live,
    })
  })

  it('grupo encerrado: a tabela final do grupo, sem buscar a ao vivo', async () => {
    const final = buildTable(['A', 'B'])
    mocks.findUnique.mockResolvedValue({
      closedAt: new Date('2025-12-10'),
      finalStandings: final,
      season: { finalStandings: null },
    })

    const response = await call(2025)
    await expect(response.json()).resolves.toEqual({
      year: 2025,
      closed: true,
      table: final,
    })
    expect(mocks.getStandings).not.toHaveBeenCalled()
  })

  it('sem tabela disponível: 503', async () => {
    mocks.getStandings.mockRejectedValue(new Error('No standings'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await call(2026)
    expect(response.status).toBe(503)
  })
})
