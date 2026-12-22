import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prisma: {
    user: { findMany: vi.fn() },
    adminAction: { create: vi.fn(), findMany: vi.fn() },
    requestStatus: { findUnique: vi.fn() },
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))

import {
  diffSettings,
  memberStatusAction,
  recordAdminAction,
  settingsSnapshotOf,
} from '@/lib/admin-audit'
import { describeAdminAction } from '@/utils/admin-log.utils'

describe('recordAdminAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.prisma.user.findMany.mockResolvedValue([
      { id: 'ana', name: 'Ana' },
      { id: 'bia', name: 'Bia' },
    ])
  })

  it('copies the actor and target names, so the log survives renames', async () => {
    await recordAdminAction({
      actorId: 'ana',
      action: 'SPECIAL_PICK_DENIED',
      groupId: 'g1',
      season: 2026,
      targetUserId: 'bia',
      details: { team: 'Bahia', position: 7 },
    })

    expect(mocks.prisma.adminAction.create).toHaveBeenCalledWith({
      data: {
        actorId: 'ana',
        actorName: 'Ana',
        action: 'SPECIAL_PICK_DENIED',
        groupId: 'g1',
        season: 2026,
        targetId: 'bia',
        targetName: 'Bia',
        details: { team: 'Bahia', position: 7 },
      },
    })
  })

  it('ADMIN_SECRET (no user): actor stays null, no user lookup', async () => {
    await recordAdminAction({
      actorId: null,
      action: 'RULE_DELETED',
      targetId: 'r1',
      targetName: 'Campeão',
    })
    expect(mocks.prisma.user.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.adminAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: null,
        actorName: null,
        targetId: 'r1',
        targetName: 'Campeão',
      }),
    })
  })

  it('never throws: a failed write is logged and the action stands', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.prisma.adminAction.create.mockRejectedValue(new Error('db down'))
    await expect(
      recordAdminAction({ actorId: 'ana', action: 'GROUP_BETS_CLOSED' })
    ).resolves.toBeUndefined()
    expect(log).toHaveBeenCalled()
  })
})

describe('memberStatusAction', () => {
  it('maps the request status to the log action', async () => {
    for (const [status, action] of [
      ['APPROVED', 'MEMBER_APPROVED'],
      ['REJECTED', 'MEMBER_REJECTED'],
      ['PENDING', 'MEMBER_PENDING'],
    ]) {
      mocks.prisma.requestStatus.findUnique.mockResolvedValue({ status })
      await expect(memberStatusAction('s1')).resolves.toBe(action)
    }
  })
})

describe('group settings diff', () => {
  const group = {
    name: 'Bolão',
    isPrivate: true,
    allowPublicViewing: false,
    deadlineAt: new Date('2026-03-31T23:59:00Z'),
  }

  it('keeps only what changed', () => {
    const before = settingsSnapshotOf(group)
    const after = settingsSnapshotOf({
      ...group,
      deadlineAt: '2026-04-05T23:59:00.000Z',
      secondHalfEnabled: true,
      secondHalfDeadlineAt: '2026-07-31T23:59:00.000Z',
    })
    expect(diffSettings(before, after)).toEqual({
      deadlineAt: {
        from: '2026-03-31T23:59:00.000Z',
        to: '2026-04-05T23:59:00.000Z',
      },
      secondHalfEnabled: { from: false, to: true },
      secondHalfDeadlineAt: { from: null, to: '2026-07-31T23:59:00.000Z' },
    })
  })

  it('same values (dates as Date or string): nothing changed', () => {
    expect(
      diffSettings(
        settingsSnapshotOf(group),
        settingsSnapshotOf({
          ...group,
          deadlineAt: group.deadlineAt.toISOString(),
        })
      )
    ).toEqual({})
  })
})

describe('describeAdminAction', () => {
  it('reads as a sentence with the details below', () => {
    expect(
      describeAdminAction({
        action: 'SPECIAL_PICK_DENIED',
        actorName: 'Ana',
        targetName: 'Bia',
        details: {
          kind: 'KAMIKAZE',
          team: 'Bahia',
          position: 7,
          note: 'Combinado',
        },
      })
    ).toEqual({
      sentence: 'Ana negou a aposta extra de Bia',
      details: ['Kamikaze: Bahia em 7º', 'Motivo: Combinado'],
    })
  })

  it('settings changes list each field with before and after', () => {
    const { sentence, details } = describeAdminAction({
      action: 'GROUP_SETTINGS_UPDATED',
      actorName: 'Ana',
      targetName: null,
      details: {
        changes: {
          isPrivate: { from: false, to: true },
          kamikazePenalty: { from: null, to: 5 },
        },
      },
    })
    expect(sentence).toBe('Ana alterou as configurações do grupo')
    expect(details).toEqual([
      'grupo privado: não → sim',
      'pontos perdidos no kamikaze: — → 5',
    ])
  })

  it('a forced finalization says so; unknown actions still render', () => {
    expect(
      describeAdminAction({
        action: 'SEASON_CLOSED',
        actorName: null,
        targetName: null,
        details: { force: true },
      }).details[0]
    ).toMatch(/Forçado/)
    expect(
      describeAdminAction({
        action: 'SOMETHING_NEW',
        actorName: 'Ana',
        targetName: null,
        details: null,
      }).sentence
    ).toBe('Ana something_new')
  })
})
