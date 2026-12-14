import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  executeRaw: vi.fn(),
  deleteMany: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: mocks.queryRaw,
    $executeRaw: mocks.executeRaw,
    rateLimit: { deleteMany: mocks.deleteMany },
  },
}))

import {
  consumeRateLimit,
  getClientIp,
  purgeExpiredRateLimits,
  resetRateLimit,
} from '@/lib/rate-limit'

const RULE = { limit: 5, windowSeconds: 900 }

/** $queryRaw is a tagged template: [strings, ...values]. */
const keyOfCall = (index = 0) => mocks.queryRaw.mock.calls[index][1] as string

describe('getClientIp', () => {
  it('first IP of x-forwarded-for (Headers)', () => {
    const headers = new Headers({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' })
    expect(getClientIp(headers)).toBe('203.0.113.5')
  })

  it('prefers x-vercel-forwarded-for, accepts a plain object', () => {
    expect(
      getClientIp({
        'x-vercel-forwarded-for': '198.51.100.7',
        'x-forwarded-for': '1.1.1.1',
      })
    ).toBe('198.51.100.7')
    expect(getClientIp({ 'x-real-ip': '192.0.2.9' })).toBe('192.0.2.9')
  })

  it('no header: shared "unknown" bucket', () => {
    expect(getClientIp(undefined)).toBe('unknown')
    expect(getClientIp({})).toBe('unknown')
  })
})

describe('consumeRateLimit', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('allows up to the limit, blocks above it', async () => {
    mocks.queryRaw.mockResolvedValueOnce([{ count: 5, retryAfterSeconds: 600 }])
    await expect(
      consumeRateLimit('login:email', 'a@b.com', RULE)
    ).resolves.toEqual({
      allowed: true,
      count: 5,
      remaining: 0,
      retryAfterSeconds: 600,
    })

    mocks.queryRaw.mockResolvedValueOnce([{ count: 6, retryAfterSeconds: 540 }])
    const blocked = await consumeRateLimit('login:email', 'a@b.com', RULE)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBe(540)
  })

  it('stores a hash, never the email, and normalizes case/spaces', async () => {
    mocks.queryRaw.mockResolvedValue([{ count: 1, retryAfterSeconds: 900 }])

    await consumeRateLimit('login:email', 'Ana@Exemplo.com', RULE)
    await consumeRateLimit('login:email', '  ana@exemplo.com ', RULE)

    const key = keyOfCall(0)
    expect(key.startsWith('login:email:')).toBe(true)
    expect(key).not.toContain('ana')
    expect(key).not.toContain('exemplo')
    expect(keyOfCall(1)).toBe(key)
  })

  it('fails open when the database fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.queryRaw.mockRejectedValueOnce(new Error('db down'))

    const result = await consumeRateLimit('login:ip', '203.0.113.5', RULE)

    expect(result.allowed).toBe(true)
    expect(error).toHaveBeenCalled()
  })

  it('RATE_LIMIT_DISABLED works outside production only', async () => {
    vi.stubEnv('RATE_LIMIT_DISABLED', 'true')
    vi.stubEnv('NODE_ENV', 'test')
    await consumeRateLimit('login:ip', 'x', RULE)
    expect(mocks.queryRaw).not.toHaveBeenCalled()

    vi.stubEnv('NODE_ENV', 'production')
    mocks.queryRaw.mockResolvedValueOnce([{ count: 1, retryAfterSeconds: 900 }])
    await consumeRateLimit('login:ip', 'x', RULE)
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1)
  })
})

describe('resetRateLimit / purgeExpiredRateLimits', () => {
  it('reset deletes the same key consume uses', async () => {
    mocks.queryRaw.mockResolvedValueOnce([{ count: 1, retryAfterSeconds: 900 }])
    await consumeRateLimit('login:email', 'a@b.com', RULE)
    await resetRateLimit('login:email', 'A@B.com')

    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { key: keyOfCall(0) },
    })
  })

  it('purge returns the number of rows removed and 0 on failure', async () => {
    mocks.executeRaw.mockResolvedValueOnce(3)
    await expect(purgeExpiredRateLimits()).resolves.toBe(3)

    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.executeRaw.mockRejectedValueOnce(new Error('db down'))
    await expect(purgeExpiredRateLimits()).resolves.toBe(0)
  })
})
