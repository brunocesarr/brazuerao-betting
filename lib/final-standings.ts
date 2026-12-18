import { prisma } from '@/lib/prisma'
import { isTableComplete } from '@/lib/season-lifecycle'
import {
  type FinalStandingsAPIResponse,
  type TeamPositionAPIResponse,
} from '@/types/api'

/** Reads a stored table defensively, ordered by position. */
export const parseStoredTable = (value: unknown): TeamPositionAPIResponse[] => {
  if (!Array.isArray(value)) return []

  return value
    .flatMap((item) => {
      const team = (item ?? {}) as Record<string, unknown>
      const position = Number(team.position)
      const name = typeof team.name === 'string' ? team.name.trim() : ''
      if (!Number.isInteger(position) || position < 1 || !name) return []
      return [
        {
          position,
          played: Number(team.played) || 0,
          name,
          ...(typeof team.shield === 'string' && team.shield
            ? { shield: team.shield }
            : {}),
        },
      ]
    })
    .sort((a, b) => a.position - b.position)
}

/**
 * The table a group's season was scored against, once its ranking is
 * frozen: the group's own table when an admin finalized it by hand,
 * otherwise the season's final table. Open seasons return no table, so a
 * table still in progress is never presented as final.
 */
export async function getFinalStandingsForGroup(
  groupId: string,
  year: number
): Promise<FinalStandingsAPIResponse> {
  const empty: FinalStandingsAPIResponse = {
    year,
    closed: false,
    source: null,
    partial: false,
    table: [],
  }

  const groupSeason = await prisma.groupSeason.findUnique({
    where: { groupId_year: { groupId, year } },
    select: {
      closedAt: true,
      finalStandings: true,
      season: { select: { finalStandings: true } },
    },
  })
  if (!groupSeason?.closedAt) return empty

  const own = parseStoredTable(groupSeason.finalStandings)
  const table =
    own.length > 0 ? own : parseStoredTable(groupSeason.season.finalStandings)
  if (table.length === 0) return { ...empty, closed: true }

  return {
    year,
    closed: true,
    source: own.length > 0 ? 'group' : 'season',
    // Same tolerance the season close accepts (one cancelled match).
    partial: !isTableComplete(table, 1),
    table,
  }
}
