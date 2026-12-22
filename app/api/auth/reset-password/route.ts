import { TOO_MANY_RESET_ATTEMPTS } from '@/constants/auth.constants'
import { consumeRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { resetPasswordSchema } from '@/lib/validations/auth.schema'
import { resetPassword } from '@/services/password-reset.service'
import { type NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const byIp = await consumeRateLimit(
      'reset-password:ip',
      getClientIp(request.headers),
      RATE_LIMITS.resetPasswordPerIp
    )
    if (!byIp.allowed) {
      return NextResponse.json(
        { error: TOO_MANY_RESET_ATTEMPTS },
        {
          status: 429,
          headers: { 'Retry-After': String(byIp.retryAfterSeconds) },
        }
      )
    }

    const body = await request.json().catch(() => null)

    // Validate input
    const validation = resetPasswordSchema.safeParse(body)

    if (!validation.success) {
      return NextResponse.json(
        {
          error: validation.error.issues
            .map((issue) => issue.message)
            .join(';'),
        },
        { status: 400 }
      )
    }

    const { token, password } = validation.data

    // Reset password
    const result = await resetPassword(token, password)

    if (!result.success) {
      return NextResponse.json({ error: result.message }, { status: 400 })
    }

    return NextResponse.json({
      success: true,
      message: result.message,
    })
  } catch (error) {
    console.error('[API] Reset password error:', error)
    return NextResponse.json(
      { error: 'Erro ao resetar senha' },
      { status: 500 }
    )
  }
}
