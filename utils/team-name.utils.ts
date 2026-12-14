/**
 * Case/accent/whitespace-insensitive team name, for comparisons.
 * Safe for both server and client code (no server-only imports).
 */
export const normalizeTeamName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** True when the bet and the team list do not contain the same teams. */
export const isBetOutdated = (
  predictions: string[],
  teamNames: string[]
): boolean => {
  const teams = new Set(teamNames.map(normalizeTeamName))
  const bet = new Set(predictions.map(normalizeTeamName))

  return (
    predictions.some((name) => !teams.has(normalizeTeamName(name))) ||
    teamNames.some((name) => !bet.has(normalizeTeamName(name)))
  )
}
