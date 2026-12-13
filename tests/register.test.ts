import {
  REGISTER_FAILED,
  TOO_MANY_REGISTRATIONS,
} from '@/constants/auth.constants'
import { Prisma } from '@prisma/client'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  createUser: vi.fn(),
  consume: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findFirst: mocks.findFirst } },
}))
vi.mock('@/repositories/brazuerao.repository', () => ({
  createUser: mocks.createUser,
}))
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  consumeRateLimit: mocks.consume,
}))

import { POST } from '@/app/api/register/route'

const BODY = { name: 'Ana', email: 'ana@exemplo.com', password: 'Senha@123' }

const post = (body: unknown = BODY) =>
  POST(
    new NextRequest('http://localhost/api/register', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.5',
      },
    })
  )

describe('POST /api/register', () => {
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    mocks.consume.mockResolvedValue({
      allowed: true,
      count: 1,
      remaining: 9,
      retryAfterSeconds: 3600,
    })
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('email already registered: generic message; the real reason only in logs', async () => {
    mocks.findFirst.mockResolvedValue({ id: 'u1' })

    const response = await post()
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body).toEqual({ error: REGISTER_FAILED })
    expect(JSON.stringify(body)).not.toMatch(/cadastrado/i)
    expect(warn).toHaveBeenCalledWith('[register] E-mail já cadastrado', {
      email: 'a***@exemplo.com',
    })
    expect(mocks.createUser).not.toHaveBeenCalled()
  })

  it('simultaneous sign-up (P2002): same generic message', async () => {
    mocks.findFirst.mockResolvedValue(null)
    mocks.createUser.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      })
    )

    const response = await post()

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: REGISTER_FAILED })
    expect(warn).toHaveBeenCalledWith(
      '[register] E-mail já cadastrado (cadastro simultâneo)',
      { email: 'a***@exemplo.com' }
    )
  })

  it('over the limit: 429 with Retry-After, without touching the database', async () => {
    mocks.consume.mockResolvedValue({
      allowed: false,
      count: 11,
      remaining: 0,
      retryAfterSeconds: 1200,
    })

    const response = await post()

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('1200')
    expect(await response.json()).toEqual({ error: TOO_MANY_REGISTRATIONS })
    expect(mocks.findFirst).not.toHaveBeenCalled()
  })

  it('valid new account: creates the user (email lowercased)', async () => {
    mocks.findFirst.mockResolvedValue(null)
    mocks.createUser.mockResolvedValue({
      id: 'u2',
      name: 'Ana',
      email: 'ana@exemplo.com',
    })

    const response = await post({ ...BODY, email: ' Ana@Exemplo.com ' })

    expect(response.status).toBe(200)
    expect(mocks.createUser).toHaveBeenCalledWith(
      'Ana',
      'ana@exemplo.com',
      'Senha@123'
    )
  })

  it('invalid body: 400 "Dados inválidos"', async () => {
    const response = await post({ email: 'nao-e-email' })
    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe('Dados inválidos')
  })
})
