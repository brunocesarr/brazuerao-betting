import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  class WebPushError extends Error {
    constructor(
      message: string,
      public statusCode: number,
      public body = ''
    ) {
      super(message)
    }
  }
  return {
    WebPushError,
    sendNotification: vi.fn(),
    setVapidDetails: vi.fn(),
    prisma: {
      pushSubscription: { findMany: vi.fn(), deleteMany: vi.fn() },
    },
  }
})

vi.mock('web-push', () => ({
  sendNotification: mocks.sendNotification,
  setVapidDetails: mocks.setVapidDetails,
  WebPushError: mocks.WebPushError,
}))
vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))

import { resetPushConfigForTests, sendPushToUsers } from '@/lib/push'

const device = (id: string, userId: string) => ({
  id,
  userId,
  endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
  p256dh: 'p',
  auth: 'a',
})

describe('sendPushToUsers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    resetPushConfigForTests()
    vi.stubEnv('VAPID_PUBLIC_KEY', 'pub')
    vi.stubEnv('VAPID_PRIVATE_KEY', 'priv')
    vi.stubEnv('VAPID_SUBJECT', 'mailto:ops@example.com')
    mocks.prisma.pushSubscription.deleteMany.mockImplementation(
      async ({ where }: { where: { id: { in: string[] } } }) => ({
        count: where.id.in.length,
      })
    )
  })

  it('does nothing without VAPID keys', async () => {
    vi.stubEnv('VAPID_PRIVATE_KEY', '')
    const report = await sendPushToUsers([
      { userId: 'u1', payload: { title: 't', body: 'b' } },
    ])
    expect(report).toEqual({ sent: 0, removed: 0, failed: 0 })
    expect(mocks.prisma.pushSubscription.findMany).not.toHaveBeenCalled()
  })

  it('sends to every device of the user and deletes the gone ones', async () => {
    mocks.prisma.pushSubscription.findMany.mockResolvedValue([
      device('d1', 'u1'),
      device('d2', 'u1'),
      device('d3', 'u1'),
      device('other', 'u2'),
    ])
    mocks.sendNotification
      .mockResolvedValueOnce({ statusCode: 201 })
      .mockRejectedValueOnce(new mocks.WebPushError('gone', 410))
      .mockRejectedValueOnce(new mocks.WebPushError('boom', 500))

    const report = await sendPushToUsers([
      { userId: 'u1', payload: { title: 'Oi', body: 'Teste', url: '/x' } },
    ])

    expect(mocks.sendNotification).toHaveBeenCalledTimes(3)
    expect(JSON.parse(mocks.sendNotification.mock.calls[0][1])).toEqual({
      title: 'Oi',
      body: 'Teste',
      url: '/x',
    })
    expect(report).toEqual({ sent: 1, removed: 1, failed: 1 })
    expect(mocks.prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['d2'] } },
    })
  })
})
