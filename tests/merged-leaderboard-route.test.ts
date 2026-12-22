import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  build: vi.fn(),
  session: vi.fn(),
}))

vi.mock('next-auth', () => ({ getServerSession: mocks.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/season', () => ({
  resolveSeasonYear: vi.fn(async (param: string | null) =>
    Number(param ?? 2026)
  ),
}))
vi.mock('@/lib/merged-leaderboard', async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    '@/lib/merged-leaderboard'
  )
  return { ...actual, buildMergedLeaderboard: mocks.build }
})

import { GET } from '@/app/api/leaderboard/merged/route'
import { MergedLeaderboardError } from '@/lib/merged-leaderboard'

const call = (query: string) =>
  GET(new NextRequest(`http://localhost/api/leaderboard/merged?${query}`))

describe('GET /api/leaderboard/merged', () => {
  beforeEach(() => {
    mocks.session.mockResolvedValue({ user: { id: 'u1' } })
    mocks.build.mockResolvedValue({ entries: [] })
  })

  it('fewer than two groups: 400 without computing anything', async () => {
    const response = await call('groups=g1,g1')
    expect(response.status).toBe(400)
    expect(mocks.build).not.toHaveBeenCalled()
  })

  it('more than ten groups: 400', async () => {
    const ids = Array.from({ length: 11 }, (_, i) => `g${i}`).join(',')
    const response = await call(`groups=${ids}`)
    expect(response.status).toBe(400)
  })

  it('passes groups, season, viewer and rules; never cached', async () => {
    const response = await call('groups=g1,g2&season=2025&rules=g2')

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    expect(mocks.build).toHaveBeenCalledWith({
      groupIds: ['g1', 'g2'],
      season: 2025,
      viewerId: 'u1',
      rulesGroupId: 'g2',
    })
  })

  it("rules=own (or missing) keeps each group's points", async () => {
    await call('groups=g1,g2&rules=own')
    expect(mocks.build).toHaveBeenLastCalledWith(
      expect.objectContaining({ rulesGroupId: null })
    )
    await call('groups=g1,g2')
    expect(mocks.build).toHaveBeenLastCalledWith(
      expect.objectContaining({ rulesGroupId: null, viewerId: 'u1' })
    )
  })

  it('a refused merge answers its own status and message', async () => {
    mocks.build.mockRejectedValue(
      new MergedLeaderboardError('Grupo não encontrado', 404)
    )
    const response = await call('groups=g1,g2')
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({
      error: 'Grupo não encontrado',
    })
  })
})
