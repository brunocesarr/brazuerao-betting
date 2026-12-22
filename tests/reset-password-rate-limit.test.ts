import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  consumeRateLimit: vi.fn(),
  resetPassword: vi.fn(),
  verifyResetToken: vi.fn(),
}))

vi.mock('@/lib/rate-limit', () => ({
  consumeRateLimit: mocks.consumeRateLimit,
  getClientIp: () => '203.0.113.5',
  RATE_LIMITS: {
    resetPasswordPerIp: { limit: 10, windowSeconds: 3600 },
    verifyResetTokenPerIp: { limit: 30, windowSeconds: 3600 },
  },
}))
vi.mock('@/services/password-reset.service', () => ({
  resetPassword: mocks.resetPassword,
  verifyResetToken: mocks.verifyResetToken,
}))

import { POST as resetPOST } from '@/app/api/auth/reset-password/route'
import { POST as verifyPOST } from '@/app/api/auth/verify-reset-token/route'

const request = (path: string, body: unknown) =>
  new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

const blocked = { allowed: false, retryAfterSeconds: 120 }
const allowed = { allowed: true, retryAfterSeconds: 0 }

describe('password reset endpoints are rate limited per IP', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.consumeRateLimit.mockResolvedValue(allowed)
  })

  it('reset-password: over the limit answers 429 and never touches the token', async () => {
    mocks.consumeRateLimit.mockResolvedValue(blocked)
    const response = await resetPOST(
      request('/api/auth/reset-password', {
        token: 't',
        password: 'Senha123!',
        confirmPassword: 'Senha123!',
      })
    )
    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('120')
    expect(mocks.resetPassword).not.toHaveBeenCalled()
    expect(mocks.consumeRateLimit).toHaveBeenCalledWith(
      'reset-password:ip',
      '203.0.113.5',
      expect.objectContaining({ limit: 10 })
    )
  })

  it('verify-reset-token: over the limit answers 429 with valid=false', async () => {
    mocks.consumeRateLimit.mockResolvedValue(blocked)
    const response = await verifyPOST(
      request('/api/auth/verify-reset-token', { token: 't' })
    )
    expect(response.status).toBe(429)
    await expect(response.json()).resolves.toMatchObject({ valid: false })
    expect(mocks.verifyResetToken).not.toHaveBeenCalled()
  })

  it('verify-reset-token: within the limit checks the token', async () => {
    mocks.verifyResetToken.mockResolvedValue({ valid: true })
    const response = await verifyPOST(
      request('/api/auth/verify-reset-token', { token: 't' })
    )
    expect(response.status).toBe(200)
    expect(mocks.verifyResetToken).toHaveBeenCalledWith('t')
  })

  it('verify-reset-token: a body without token is a 400', async () => {
    const response = await verifyPOST(
      request('/api/auth/verify-reset-token', { token: 42 })
    )
    expect(response.status).toBe(400)
  })
})
