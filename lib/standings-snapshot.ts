import { prisma } from '@/lib/prisma'
import { type TeamPositionAPIResponse } from '@/types/api'
import { type Prisma } from '@prisma/client'

/** One row per scraped source. */
const GLOBO_SNAPSHOT_KEY = 'globo-esporte:brasileirao-serie-a'

export type StandingsSnapshot = {
  data: TeamPositionAPIResponse[]
  fetchedAt: Date
}

/** Stores the last good live table. Callers must validate it first. */
export async function saveStandingsSnapshot(
  table: TeamPositionAPIResponse[]
): Promise<void> {
  const data = table as unknown as Prisma.InputJsonValue
  const fetchedAt = new Date()

  await prisma.standingsSnapshot.upsert({
    where: { key: GLOBO_SNAPSHOT_KEY },
    create: { key: GLOBO_SNAPSHOT_KEY, data, fetchedAt },
    update: { data, fetchedAt },
  })
}

/**
 * Reads the last good live table. Shape is coerced here; plausibility
 * (positions, names, size) must be re-validated by the caller.
 */
export async function loadStandingsSnapshot(): Promise<StandingsSnapshot | null> {
  const row = await prisma.standingsSnapshot.findUnique({
    where: { key: GLOBO_SNAPSHOT_KEY },
  })
  if (!row || !Array.isArray(row.data)) return null

  const data: TeamPositionAPIResponse[] = (row.data as unknown[]).flatMap(
    (item) => {
      if (!item || typeof item !== 'object') return []
      const { position, played, name, shield } = item as Record<string, unknown>
      return [
        {
          position: Number(position),
          played: Number(played),
          name: String(name ?? '').trim(),
          shield: typeof shield === 'string' ? shield : undefined,
        },
      ]
    }
  )

  return { data, fetchedAt: row.fetchedAt }
}
