/** Link to a participant's details. The season makes it work on its own. */
export function leaderboardDetailsHref(
  userId: string,
  groupId: string,
  season?: number | null
): string {
  const params = new URLSearchParams({ userId, groupId })
  if (season) params.set('season', String(season))
  return `/leaderboard/details?${params.toString()}`
}

/** `season` query param, or null when missing/invalid. */
export function parseSeasonParam(value: string | null): number | null {
  if (!value) return null
  const year = Number(value)
  return Number.isInteger(year) && year >= 1900 && year <= 9999 ? year : null
}

export type DetailsStatus = 'loading' | 'found' | 'not-found'

/**
 * State of the details page. `ready`: the ranking of the requested group
 * and season is loaded. `unavailable`: that season's groups are loaded and
 * the group is not among them (no access, or it did not play that year).
 */
export function getDetailsStatus({
  userId,
  groupId,
  ready,
  unavailable,
  found,
}: {
  userId: string | null
  groupId: string | null
  ready: boolean
  unavailable: boolean
  found: boolean
}): DetailsStatus {
  if (!userId || !groupId || unavailable) return 'not-found'
  if (!ready) return 'loading'
  return found ? 'found' : 'not-found'
}
