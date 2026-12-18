/**
 * Pure helpers to find bets whose team names are not in a season table.
 * No server-only imports: used by lib/bet-team-guard.ts (season close),
 * scripts/check-db-invariants.ts and the tests.
 */
import { normalizeTeamName } from './team-name.utils'

/**
 * Team names from a standings table, Season.teams or Season.finalStandings
 * (array of objects with `name`, or of strings). Null when nothing usable.
 */
export const teamNamesOf = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) return null

  const names = value.flatMap((item) => {
    if (typeof item === 'string') return item.trim() ? [item] : []
    if (item && typeof item === 'object') {
      const { name } = item as { name?: unknown }
      if (typeof name === 'string' && name.trim()) return [name]
    }
    return []
  })

  return names.length > 0 ? names : null
}

/** Bet.predictions (Json) as a list of names; anything else is dropped. */
export const predictionsOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []

/** Names in `predictions` that match no team in `known` (deduplicated). */
const unknownIn = (predictions: string[], known: Set<string>): string[] => {
  const seen = new Set<string>()
  return predictions.filter((name) => {
    const key = normalizeTeamName(name)
    if (known.has(key) || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Names in `predictions` that match no team in `knownNames`. */
export const unknownTeamNames = (
  predictions: string[],
  knownNames: string[]
): string[] =>
  unknownIn(predictions, new Set(knownNames.map(normalizeTeamName)))

export interface BetTeamsInput {
  id: string
  userId: string
  groupId: string | null
  predictions: unknown
}

export interface BetWithUnknownTeams {
  betId: string
  userId: string
  groupId: string | null
  unknown: string[]
}

/** Every bet with at least one team outside `knownNames`. */
export function findBetsWithUnknownTeams(
  bets: BetTeamsInput[],
  knownNames: string[]
): BetWithUnknownTeams[] {
  const known = new Set(knownNames.map(normalizeTeamName))

  return bets.flatMap((bet) => {
    const unknown = unknownIn(predictionsOf(bet.predictions), known)
    return unknown.length > 0
      ? [{ betId: bet.id, userId: bet.userId, groupId: bet.groupId, unknown }]
      : []
  })
}

/** Distinct unknown names across all problems, sorted for stable output. */
export const summarizeUnknownTeams = (
  problems: BetWithUnknownTeams[]
): string[] =>
  [...new Set(problems.flatMap((problem) => problem.unknown))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR')
  )
