import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  recordAdminAction: vi.fn(),
  reviewSpecialPick: vi.fn(),
  assertGroupManager: vi.fn(),
  listGroupAdminActions: vi.fn(),
  session: {
    current: { user: { id: 'ana' } } as { user: { id: string } } | null,
  },
}))

vi.mock('next-auth', () => ({
  getServerSession: vi.fn(async () => mocks.session.current),
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/admin-audit', () => ({
  recordAdminAction: mocks.recordAdminAction,
  listGroupAdminActions: mocks.listGroupAdminActions,
}))
vi.mock('@/repositories/special-pick.repository', () => ({
  reviewSpecialPick: mocks.reviewSpecialPick,
}))
vi.mock('@/lib/special-pick-http', () => ({
  specialPickErrorResponse: () => null,
}))
vi.mock('@/lib/group-roles', () => ({
  assertGroupManager: mocks.assertGroupManager,
  GroupForbiddenError: class GroupForbiddenError extends Error {},
}))

import { POST as reviewPOST } from '@/app/api/bets/special/[pickId]/review/route'
import { GET as logGET } from '@/app/api/user/groups/[groupId]/admin-actions/route'
import { GroupForbiddenError } from '@/lib/group-roles'

describe('admin log wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.session.current = { user: { id: 'ana' } }
  })

  it('denying a special pick records who, whose pick and why', async () => {
    mocks.reviewSpecialPick.mockResolvedValue({
      id: 'p1',
      groupId: 'g1',
      season: 2026,
      userId: 'bia',
      kind: 'BONUS',
      team: 'Bahia',
      position: 7,
    })

    const response = await reviewPOST(
      new NextRequest('http://localhost/api/bets/special/p1/review', {
        method: 'POST',
        body: JSON.stringify({ action: 'DENY', note: 'Fora do combinado' }),
      }),
      { params: Promise.resolve({ pickId: 'p1' }) }
    )

    expect(response.status).toBe(200)
    expect(mocks.recordAdminAction).toHaveBeenCalledWith({
      actorId: 'ana',
      action: 'SPECIAL_PICK_DENIED',
      groupId: 'g1',
      season: 2026,
      targetUserId: 'bia',
      details: {
        pickId: 'p1',
        kind: 'BONUS',
        team: 'Bahia',
        position: 7,
        note: 'Fora do combinado',
      },
    })
  })

  it('a failed review records nothing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.reviewSpecialPick.mockRejectedValue(new Error('nope'))
    await reviewPOST(
      new NextRequest('http://localhost/api/bets/special/p1/review', {
        method: 'POST',
        body: JSON.stringify({ action: 'KEEP' }),
      }),
      { params: Promise.resolve({ pickId: 'p1' }) }
    )
    expect(mocks.recordAdminAction).not.toHaveBeenCalled()
  })

  it('the group log is for group managers only', async () => {
    mocks.assertGroupManager.mockRejectedValue(new GroupForbiddenError('no'))
    const response = await logGET(
      new NextRequest('http://localhost/api/user/groups/g1/admin-actions'),
      { params: Promise.resolve({ groupId: 'g1' }) }
    )
    expect(response.status).toBe(403)
    expect(mocks.listGroupAdminActions).not.toHaveBeenCalled()
  })

  it('managers get the entries; ?before pages back', async () => {
    mocks.assertGroupManager.mockResolvedValue({})
    mocks.listGroupAdminActions.mockResolvedValue([{ id: 'a1' }])
    const response = await logGET(
      new NextRequest(
        'http://localhost/api/user/groups/g1/admin-actions?before=2026-06-01T00:00:00.000Z'
      ),
      { params: Promise.resolve({ groupId: 'g1' }) }
    )
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ actions: [{ id: 'a1' }] })
    expect(mocks.listGroupAdminActions).toHaveBeenCalledWith('g1', {
      before: new Date('2026-06-01T00:00:00.000Z'),
    })
  })
})
