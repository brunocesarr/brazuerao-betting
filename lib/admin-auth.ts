import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'

/**
 * Guards cron and manual-override endpoints with a shared bearer secret
 * (`CRON_SECRET`; Vercel Cron sends it automatically). Fails closed: if the
 * secret is not configured, nothing is authorized.
 *
 * Returns a response to send back when the request is rejected, or null when
 * it may proceed.
 */
export function rejectUnlessAuthorized(request: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured' },
      { status: 503 }
    )
  }

  const provided = request.headers.get('authorization') ?? ''
  const expected = `Bearer ${secret}`
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)

  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }
  return null
}
