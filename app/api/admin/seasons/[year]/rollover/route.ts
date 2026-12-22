import { adminActorOf, recordAdminAction } from '@/lib/admin-audit'
import { rejectUnlessAdmin } from '@/lib/admin-auth'
import { rolloverSeason } from '@/lib/season-lifecycle'
import { NextResponse } from 'next/server'
import { z } from 'zod'

// Closing and rollover score every group; allow more than the default.
export const maxDuration = 60

const bodySchema = z
  .object({
    betsCloseAt: z.coerce.date().optional(),
    force: z.boolean().optional(),
  })
  .strict()

/**
 * Manual override: open the season after `year` and carry groups over.
 * ADMIN_SECRET or ROOT session.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ year: string }> }
) {
  const rejected = await rejectUnlessAdmin(request)
  if (rejected) return rejected

  const year = parseInt((await params).year)
  if (!Number.isInteger(year)) {
    return NextResponse.json({ error: 'Invalid year' }, { status: 400 })
  }

  const body = bodySchema.safeParse(await request.json().catch(() => ({})))
  if (!body.success) {
    return NextResponse.json(
      { error: 'Invalid body', details: body.error.issues },
      { status: 400 }
    )
  }

  try {
    const result = await rolloverSeason(year, body.data)
    await recordAdminAction({
      actorId: await adminActorOf(),
      action: 'SEASON_ROLLED_OVER',
      season: year,
      details: {
        force: body.data.force ?? false,
        betsCloseAt: body.data.betsCloseAt ?? null,
      },
    })
    return NextResponse.json(result)
  } catch (error) {
    console.error('[admin] rollover failed:', error)
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 409 }
    )
  }
}
