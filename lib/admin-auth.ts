import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { timingSafeEqual } from 'crypto'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'

const matchesBearer = (request: Request, secret: string): boolean => {
  const provided = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  )
}

/**
 * Guards the cron endpoint with `CRON_SECRET` (Vercel Cron sends it
 * automatically). Fails closed when the secret is not configured.
 */
export function rejectUnlessCron(request: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured' },
      { status: 503 }
    )
  }
  if (!matchesBearer(request, secret)) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }
  return null
}

/** @deprecated use rejectUnlessCron */
export const rejectUnlessAuthorized = rejectUnlessCron

/**
 * Guards manual-override endpoints. Accepts either:
 * - `Authorization: Bearer <ADMIN_SECRET>` (must differ from CRON_SECRET), or
 * - a logged-in user flagged as site admin (User.isSiteAdmin).
 * Group roles (including ROOT) never grant access here, and the machine
 * cron secret is never accepted.
 */
export async function rejectUnlessAdmin(
  request: Request
): Promise<NextResponse | null> {
  const adminSecret = process.env.ADMIN_SECRET
  if (adminSecret) {
    if (adminSecret === process.env.CRON_SECRET) {
      console.error('[admin-auth] ADMIN_SECRET must differ from CRON_SECRET')
    } else if (matchesBearer(request, adminSecret)) {
      return null
    }
  }

  const session = await getServerSession(authOptions)
  const userId = session?.user?.id
  if (!userId) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isSiteAdmin: true },
  })
  if (!user?.isSiteAdmin) {
    return NextResponse.json({ error: 'Acesso negado' }, { status: 403 })
  }
  return null
}
