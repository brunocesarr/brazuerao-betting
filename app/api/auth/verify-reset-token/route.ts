import { TOO_MANY_RESET_ATTEMPTS } from '@/constants/auth.constants'
import { consumeRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { verifyResetToken } from '@/services/password-reset.service'
import { type NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const byIp = await consumeRateLimit(
      'verify-reset-token:ip',
      getClientIp(request.headers),
      RATE_LIMITS.verifyResetTokenPerIp
    )
    if (!byIp.allowed) {
      return NextResponse.json(
        { valid: false, message: TOO_MANY_RESET_ATTEMPTS },
        {
          status: 429,
          headers: { 'Retry-After': String(byIp.retryAfterSeconds) },
        }
      )
    }

    const body = await request.json().catch(() => null)
    const token = typeof body?.token === 'string' ? body.token : null

    if (!token) {
      return NextResponse.json(
        { valid: false, message: 'Token não fornecido' },
        { status: 400 }
      )
    }

    const result = await verifyResetToken(token)

    return NextResponse.json(result)
  } catch (error) {
    console.error('[API] Verify token error:', error)
    return NextResponse.json(
      { valid: false, message: 'Erro ao verificar token' },
      { status: 500 }
    )
  }
}
