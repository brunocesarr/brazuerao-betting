import {
  REGISTER_FAILED,
  TOO_MANY_REGISTRATIONS,
} from '@/constants/auth.constants'
import { prisma } from '@/lib/prisma'
import { consumeRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { createUser } from '@/repositories/brazuerao.repository'
import { Prisma } from '@prisma/client'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

/**
 * Server-side floor for sign-ups. The form applies stricter rules; this
 * only guarantees the API cannot be called directly with garbage (empty
 * names, invalid emails, huge payloads for bcrypt).
 */
const bodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(100),
})

/** "ana@exemplo.com" -> "a***@exemplo.com": useful in logs, not PII. */
const maskEmail = (email: string) => {
  const [local = '', domain = ''] = email.split('@')
  return `${local.slice(0, 1)}***@${domain}`
}

/**
 * Refuses the sign-up with a generic message. The real reason is logged
 * only, so the response does not confirm that an email has an account.
 */
const registrationFailed = (email: string, reason: string) => {
  console.warn(`[register] ${reason}`, { email: maskEmail(email) })
  return NextResponse.json({ error: REGISTER_FAILED }, { status: 400 })
}

export async function POST(request: NextRequest) {
  // Every attempt counts, valid or not (fails open, never throws).
  const limit = await consumeRateLimit(
    'register:ip',
    getClientIp(request.headers),
    RATE_LIMITS.registerPerIp
  )
  if (!limit.allowed) {
    console.warn('[register] rate limited', {
      retryAfterSeconds: limit.retryAfterSeconds,
    })
    return NextResponse.json(
      { error: TOO_MANY_REGISTRATIONS },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      }
    )
  }

  let email: string | undefined

  try {
    const body = bodySchema.safeParse(await request.json().catch(() => null))
    if (!body.success) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: body.error.issues },
        { status: 400 }
      )
    }

    const { name, password } = body.data
    email = body.data.email

    // Case-insensitive, like the login.
    const existing = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    })
    if (existing) return registrationFailed(email, 'E-mail já cadastrado')

    const user = await createUser(name, email, password)
    return NextResponse.json({ user })
  } catch (error) {
    // Two sign-ups with the same email at the same time.
    if (
      email &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return registrationFailed(
        email,
        'E-mail já cadastrado (cadastro simultâneo)'
      )
    }
    console.error('Erro no registro:', error)
    return NextResponse.json({ error: 'Falha no registro' }, { status: 500 })
  }
}
