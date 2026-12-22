import {
  INVALID_CREDENTIALS,
  TOO_MANY_ATTEMPTS,
} from '@/constants/auth.constants'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  compare: vi.fn(),
  hash: vi.fn(),
  consume: vi.fn(),
  reset: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findFirst: mocks.findFirst } },
}))
vi.mock('bcryptjs', () => ({ compare: mocks.compare, hash: mocks.hash }))
vi.mock('@/repositories/brazuerao.repository', () => ({ getUserById: vi.fn() }))
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  consumeRateLimit: mocks.consume,
  resetRateLimit: mocks.reset,
}))

import { authOptions } from '@/lib/auth'

type Authorize = (
  credentials: Record<string, string>,
  req: unknown
) => Promise<unknown>

/** next-auth v4 keeps the user-defined authorize in provider.options. */
const authorize: Authorize = (() => {
  const provider = authOptions.providers[0] as unknown as {
    authorize?: Authorize
    options?: { authorize?: Authorize }
  }
  return (provider.options?.authorize ?? provider.authorize)!
})()

const REQ = { headers: { 'x-forwarded-for': '203.0.113.5' } }
const USER = { id: 'u1', email: 'a@b.com', name: 'Ana', password: 'real-hash' }
const allowed = {
  allowed: true,
  count: 1,
  remaining: 4,
  retryAfterSeconds: 900,
}
const blocked = {
  allowed: false,
  count: 6,
  remaining: 0,
  retryAfterSeconds: 600,
}

describe('credentials login', () => {
  beforeEach(() => {
    mocks.hash.mockResolvedValue('dummy-hash')
    mocks.consume.mockResolvedValue(allowed)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('unknown email: generic message and bcrypt still runs (same timing)', async () => {
    mocks.findFirst.mockResolvedValue(null)
    mocks.compare.mockResolvedValue(false)

    await expect(
      authorize({ email: 'x@y.com', password: 'secret123' }, REQ)
    ).rejects.toThrow(INVALID_CREDENTIALS)
    expect(mocks.compare).toHaveBeenCalledWith('secret123', 'dummy-hash')
  })

  it('wrong password: same message, counter not reset', async () => {
    mocks.findFirst.mockResolvedValue(USER)
    mocks.compare.mockResolvedValue(false)

    await expect(
      authorize({ email: 'a@b.com', password: 'wrong' }, REQ)
    ).rejects.toThrow(INVALID_CREDENTIALS)
    expect(mocks.reset).not.toHaveBeenCalled()
  })

  it('valid credentials: counts by IP and email, then clears the email counter', async () => {
    mocks.findFirst.mockResolvedValue(USER)
    mocks.compare.mockResolvedValue(true)

    await expect(
      authorize({ email: '  A@B.com ', password: 'ok' }, REQ)
    ).resolves.toEqual({
      id: 'u1',
      email: 'a@b.com',
      name: 'Ana',
    })
    expect(mocks.consume).toHaveBeenCalledWith(
      'login:ip',
      '203.0.113.5',
      expect.any(Object)
    )
    expect(mocks.consume).toHaveBeenCalledWith(
      'login:email-ip',
      'A@B.com|203.0.113.5',
      expect.any(Object)
    )
    expect(mocks.consume).toHaveBeenCalledWith(
      'login:email',
      'A@B.com',
      expect.any(Object)
    )
    expect(mocks.reset).toHaveBeenCalledWith('login:email', 'A@B.com')
    expect(mocks.reset).toHaveBeenCalledWith(
      'login:email-ip',
      'A@B.com|203.0.113.5'
    )
  })

  it('IP over the limit: blocks before touching the database', async () => {
    mocks.consume.mockResolvedValueOnce(blocked)

    await expect(
      authorize({ email: 'a@b.com', password: 'x' }, REQ)
    ).rejects.toThrow(TOO_MANY_ATTEMPTS)
    expect(mocks.findFirst).not.toHaveBeenCalled()
    expect(mocks.compare).not.toHaveBeenCalled()
  })

  it('email+IP over the limit: blocks even with the right password', async () => {
    mocks.consume.mockResolvedValueOnce(allowed).mockResolvedValueOnce(blocked)
    mocks.findFirst.mockResolvedValue(USER)
    mocks.compare.mockResolvedValue(true)

    await expect(
      authorize({ email: 'a@b.com', password: 'ok' }, REQ)
    ).rejects.toThrow(TOO_MANY_ATTEMPTS)
    expect(mocks.findFirst).not.toHaveBeenCalled()
  })

  it('email over the global limit: blocks even with the right password', async () => {
    mocks.consume
      .mockResolvedValueOnce(allowed)
      .mockResolvedValueOnce(allowed)
      .mockResolvedValueOnce(blocked)
    mocks.findFirst.mockResolvedValue(USER)
    mocks.compare.mockResolvedValue(true)

    await expect(
      authorize({ email: 'a@b.com', password: 'ok' }, REQ)
    ).rejects.toThrow(TOO_MANY_ATTEMPTS)
    expect(mocks.findFirst).not.toHaveBeenCalled()
  })
})
