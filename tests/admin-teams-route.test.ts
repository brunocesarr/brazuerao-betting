import type * as TeamsModule from '@/lib/teams'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rejectUnlessAdmin: vi.fn(),
  saveTeam: vi.fn(),
  recordAdminAction: vi.fn(),
}))

vi.mock('@/lib/admin-auth', () => ({
  rejectUnlessAdmin: mocks.rejectUnlessAdmin,
}))
vi.mock('@/lib/admin-audit', () => ({
  recordAdminAction: mocks.recordAdminAction,
  adminActorOf: vi.fn().mockResolvedValue('root'),
}))
vi.mock('@/lib/teams', async () => {
  const actual = await vi.importActual<typeof TeamsModule>('@/lib/teams')
  return {
    TeamConflictError: actual.TeamConflictError,
    TeamNotFoundError: actual.TeamNotFoundError,
    saveTeam: mocks.saveTeam,
    listTeams: vi.fn(),
    deleteTeam: vi.fn(),
  }
})
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { POST } from '@/app/api/admin/teams/route'
import { TeamConflictError } from '@/lib/teams'

const post = (body: unknown) =>
  POST(
    new NextRequest('http://localhost/api/admin/teams', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  )

describe('POST /api/admin/teams', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.rejectUnlessAdmin.mockResolvedValue(null)
  })

  it('site admins only', async () => {
    mocks.rejectUnlessAdmin.mockResolvedValue(
      NextResponse.json({ error: 'Acesso negado' }, { status: 403 })
    )
    expect((await post({ name: 'Remo', aliases: [] })).status).toBe(403)
    expect(mocks.saveTeam).not.toHaveBeenCalled()
  })

  it('invalid body: 400', async () => {
    expect((await post({ name: 'R', aliases: [] })).status).toBe(400)
  })

  it('an alias of another club: 409 with the reason, nothing logged', async () => {
    mocks.saveTeam.mockRejectedValue(
      new TeamConflictError('"Galo" já é um nome de Atlético-MG')
    )
    const response = await post({ name: 'Atlético-GO', aliases: ['Galo'] })
    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toEqual({
      error: '"Galo" já é um nome de Atlético-MG',
    })
    expect(mocks.recordAdminAction).not.toHaveBeenCalled()
  })

  it('saved: 201 and recorded in the admin log', async () => {
    mocks.saveTeam.mockResolvedValue({
      id: 't1',
      name: 'Remo',
      slug: 'remo',
      aliases: ['Clube do Remo'],
    })
    const response = await post({ name: 'Remo', aliases: ['Clube do Remo'] })
    expect(response.status).toBe(201)
    expect(mocks.recordAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'root',
        action: 'TEAM_SAVED',
        targetName: 'Remo',
      })
    )
  })
})
