import { normalizeTeamName } from '@/utils/team-name.utils'

/**
 * Local (per-device) draft of a bet being edited. It lives in localStorage and
 * is never sent to the server: a half-finished table must not overwrite a
 * saved bet.
 */
export interface BetDraft {
  /** Team names in the drafted order. */
  teams: string[]
  savedAt: number
}

/** Drafts older than this are ignored (the table may have changed a lot). */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

export function draftKey(
  userId: string | undefined,
  seasonYear: number,
  groupId: string | null
): string {
  return `brazuerao:bet-draft:${userId ?? 'anon'}:${seasonYear}:${groupId ?? 'all'}`
}

export function parseDraft(raw: string | null, now: number): BetDraft | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<BetDraft>
    if (
      !Array.isArray(value.teams) ||
      !value.teams.every((t) => typeof t === 'string') ||
      typeof value.savedAt !== 'number' ||
      now - value.savedAt > DRAFT_MAX_AGE_MS
    ) {
      return null
    }
    return { teams: value.teams, savedAt: value.savedAt }
  } catch {
    return null
  }
}

/**
 * Reorders `current` (positions 1..n) following the draft. Returns null when
 * the draft does not describe exactly the same teams (team list changed), so
 * a stale draft is never applied.
 */
export function applyDraftOrder<T extends { teamName: string }>(
  current: T[],
  draftTeams: string[]
): (T & { position: number })[] | null {
  if (draftTeams.length !== current.length) return null

  const byName = new Map(current.map((p) => [normalizeTeamName(p.teamName), p]))
  const ordered: T[] = []
  for (const name of draftTeams) {
    const found = byName.get(normalizeTeamName(name))
    if (!found) return null
    byName.delete(normalizeTeamName(name))
    ordered.push(found)
  }
  return ordered.map((p, i) => ({ ...p, position: i + 1 }))
}

export function sameOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((name, i) => name === b[i])
}

/** Moves the item at `from` to `to`, renumbering positions 1..n. */
export function moveToIndex<T extends { position: number }>(
  items: T[],
  from: number,
  to: number
): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(Math.min(to, next.length), 0, item)
  return next.map((p, i) => ({ ...p, position: i + 1 }))
}
