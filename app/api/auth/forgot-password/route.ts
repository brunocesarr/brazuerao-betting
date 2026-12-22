import {
  RESET_REQUEST_ACCEPTED,
  TOO_MANY_RESET_REQUESTS,
} from '@/constants/auth.constants'
import { consumeRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { forgotPasswordSchema } from '@/lib/validations/auth.schema'
import { sendPasswordResetEmail } from '@/services/email.service'
import { createPasswordResetToken } from '@/services/password-reset.service'
import { after, type NextRequest, NextResponse } from 'next/server'

/**
 * Creates the token and sends the email. Runs after the response, so the
 * response time is the same whether or not the email has an account.
 */
async function sendResetLink(email: string) {
  try {
    const byEmail = await consumeRateLimit(
      'forgot-password:email',
      email,
      RATE_LIMITS.forgotPasswordPerEmail
    )
    if (!byEmail.allowed) {
      console.warn('[forgot-password] rate limited by email')
      return
    }

    const result = await createPasswordResetToken(email)
    if (result.success && result.token) {
      await sendPasswordResetEmail(result.email!, result.name!, result.token)
    }
  } catch (error) {
    console.error('[forgot-password] failed to send reset link:', error)
  }
}

export async function POST(request: NextRequest) {
  try {
    const byIp = await consumeRateLimit(
      'forgot-password:ip',
      getClientIp(request.headers),
      RATE_LIMITS.forgotPasswordPerIp
    )
    if (!byIp.allowed) {
      return NextResponse.json(
        { error: TOO_MANY_RESET_REQUESTS },
        {
          status: 429,
          headers: { 'Retry-After': String(byIp.retryAfterSeconds) },
        }
      )
    }

    const body = await request.json().catch(() => null)
    const validation = forgotPasswordSchema.safeParse(body)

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

    after(() => sendResetLink(validation.data.email))

    // Always the same answer: never reveals whether the email exists.
    return NextResponse.json({
      success: true,
      message: RESET_REQUEST_ACCEPTED,
    })
  } catch (error) {
    console.error('[API] Forgot password error:', error)
    return NextResponse.json(
      { error: 'Erro ao processar solicitação' },
      { status: 500 }
    )
  }
}
