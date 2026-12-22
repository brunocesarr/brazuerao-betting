import { adminActorOf, recordAdminAction } from '@/lib/admin-audit'
import { rejectUnlessAdmin } from '@/lib/admin-auth'
import { validateTable } from '@/lib/globo-esporte'
import { closeSeason } from '@/lib/season-lifecycle'
import { NextResponse } from 'next/server'
import { z } from 'zod'

// Closing and rollover score every group; allow more than the default.
export const maxDuration = 60

const bodySchema = z
  .object({
    force: z.boolean().optional(),
    // Unplayed matches tolerated by the "table is final" check.
    maxMissingMatches: z.number().int().min(0).max(5).optional(),
    // Optional hand-supplied final table (e.g. when the live source no
    // longer shows the season).
    standings: z
      .array(
        z.object({
          position: z.number().int().positive(),
          played: z.number().int().nonnegative(),
          name: z.string().min(1),
          shield: z.string().optional(),
        })
      )
      .optional(),
  })
  .strict()

/** Manual override: freeze a season now. ADMIN_SECRET or ROOT session. */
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

  // A hand-typed table freezes every group's ranking: same sanity checks
  // as a scraped one (size, unique positions and names, games played).
  if (body.data.standings) {
    try {
      validateTable(body.data.standings)
    } catch (error) {
      return NextResponse.json(
        { error: `Invalid standings: ${(error as Error).message}` },
        { status: 400 }
      )
    }
  }

  try {
    const result = await closeSeason(year, body.data)
    if (result.closed) {
      // force also freezes bets with team names the table does not know
      // (allowUnknownTeams defaults to it).
      await recordAdminAction({
        actorId: await adminActorOf(),
        action: 'SEASON_CLOSED',
        season: year,
        details: {
          force: body.data.force ?? false,
          allowUnknownTeams: body.data.force ?? false,
          maxMissingMatches: body.data.maxMissingMatches ?? null,
          handTypedTable: !!body.data.standings,
          groups: result.groups,
        },
      })
    }
    return NextResponse.json(result)
  } catch (error) {
    console.error('[admin] close season failed:', error)
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 409 }
    )
  }
}
