import { normalizeTeamName } from '@/utils/team-name.utils'

/**
 * True when the same team shows up twice, comparing normalized names
 * (accents, case, punctuation and aliases ignored). "Flamengo" and
 * "flamengo" are the same team, so a plain Set of raw strings is not enough.
 */
export const hasDuplicateTeams = (predictions: string[]): boolean => {
  const normalized = predictions.map(normalizeTeamName)
  return new Set(normalized).size !== normalized.length
}

export type BetTeamsIssue =
  | { code: 'UNKNOWN_TEAMS'; teams: string[] }
  | {
      code: 'INCOMPLETE'
      missing: string[]
      expected: number
      received: number
    }

/**
 * Checks a bet against the season's team list.
 *
 * - Official list (live table / admin list): the bet must contain exactly
 *   those teams. Unknown teams and missing teams are both rejected.
 * - Provisional list (previous season's table): teams may still change, so
 *   only the size is enforced (a full table, never a partial bet).
 * - No list: nothing to compare against.
 *
 * Assumes duplicates were already rejected (see hasDuplicateTeams).
 */
export function checkBetTeams(
  predictions: string[],
  seasonTeamNames: string[],
  official: boolean
): BetTeamsIssue | null {
  if (seasonTeamNames.length === 0) return null

  if (!official) {
    return predictions.length === seasonTeamNames.length
      ? null
      : {
          code: 'INCOMPLETE',
          missing: [],
          expected: seasonTeamNames.length,
          received: predictions.length,
        }
  }

  const known = new Map(
    seasonTeamNames.map((name) => [normalizeTeamName(name), name])
  )

  const unknown = predictions.filter(
    (name) => !known.has(normalizeTeamName(name))
  )
  if (unknown.length > 0) return { code: 'UNKNOWN_TEAMS', teams: unknown }

  const received = new Set(predictions.map(normalizeTeamName))
  const missing = [...known]
    .filter(([key]) => !received.has(key))
    .map(([, name]) => name)

  if (missing.length > 0) {
    return {
      code: 'INCOMPLETE',
      missing,
      expected: known.size,
      received: predictions.length,
    }
  }

  return null
}
