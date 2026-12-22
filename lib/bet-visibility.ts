import {
  getGroupDeadline,
  getGroupSeason,
} from '@/repositories/group-season.repository'

/** Minimal shape of a ranking row this module needs to hide. */
interface RankedEntry {
  userId: string
  predictions: string[]
  score: { ruleId: string; score: number; teams: string[] }[]
  special?: { final: boolean; lines: unknown[] }
}

/**
 * Bets are secret until the group's deadline passes (or its season is
 * closed). Past that point everybody's bet is public to the group.
 */
export async function areBetsRevealed(
  groupId: string,
  season: number,
  now: Date = new Date()
): Promise<boolean> {
  const groupSeason = await getGroupSeason(groupId, season)
  if (groupSeason?.closedAt) return true
  const deadline = await getGroupDeadline(groupId, season)
  return deadline.getTime() <= now.getTime()
}

/**
 * Before the lock, other members' bets must not leave the server: not the
 * `predictions`, and not the per-rule `teams` either (the teams that scored
 * under "exact position" spell out where they were bet). Scores and totals
 * stay, and the viewer's own row is never touched.
 */
export function redactEntries<T extends RankedEntry>(
  entries: T[],
  viewerId: string | null | undefined,
  revealed: boolean,
  { viewerIsMember = true }: { viewerIsMember?: boolean } = {}
): T[] {
  if (revealed) return entries

  return entries.map((entry) =>
    entry.userId === viewerId
      ? entry
      : {
          ...entry,
          predictions: [],
          score: entry.score.map((item) => ({ ...item, teams: [] })),
          // Extra picks (team + position) are open to approved members
          // (they may contest them) but, like the bets, not to outsiders
          // viewing a public group before the lock.
          ...(entry.special && !viewerIsMember
            ? { special: { ...entry.special, lines: [] } }
            : {}),
        }
  )
}
