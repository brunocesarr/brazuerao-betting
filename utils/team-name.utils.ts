/**
 * Case/accent/whitespace/punctuation-insensitive team name, for comparisons.
 * Also folds known alternative spellings (aliases) into one key, so
 * "Red Bull Bragantino" and "Bragantino" compare as the same team.
 * Safe for both server and client code (no server-only imports).
 *
 * The result is a comparison KEY, never a display name.
 */

/** Hyphens/dashes, underscore, dot, comma, apostrophes and slash. */
const PUNCTUATION = /[-\u2010-\u2015_.,'\u2019/]/g

const baseNormalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(PUNCTUATION, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/**
 * Alternative spelling -> canonical spelling. Both sides go through
 * baseNormalize, so accents/case/hyphens here do not matter. Add an entry
 * when a source (Globo Esporte, SofaScore, spreadsheets) renames a team.
 * Never map two different clubs to the same canonical name.
 *
 * `npm run db:check` lists bets with names outside the season list, and the
 * season close refuses to freeze results while such bets exist
 * (lib/bet-team-guard.ts): use those reports to extend this list.
 */
const RAW_TEAM_ALIASES: Record<string, string> = {
  // Athletico-PR
  'Athletico Paranaense': 'Athletico-PR',
  'Atlético Paranaense': 'Athletico-PR',
  Athletico: 'Athletico-PR', // SofaScore short name
  // Atlético-MG / Atlético-GO / América-MG
  'Atlético Mineiro': 'Atlético-MG',
  'Atlético Goianiense': 'Atlético-GO',
  'América Mineiro': 'América-MG',
  // Bragantino
  'Red Bull Bragantino': 'Bragantino',
  'RB Bragantino': 'Bragantino',
  // Others with a club suffix/prefix in some sources
  'Vasco da Gama': 'Vasco',
  'Sport Recife': 'Sport',
  'Clube do Remo': 'Remo',
  'Ceará SC': 'Ceará',
  'Fortaleza EC': 'Fortaleza',
  'EC Vitória': 'Vitória',
  'Esporte Clube Vitória': 'Vitória',
}

const TEAM_ALIASES = new Map(
  Object.entries(RAW_TEAM_ALIASES).map(([alias, canonical]) => [
    baseNormalize(alias),
    baseNormalize(canonical),
  ])
)

export const normalizeTeamName = (name: string) => {
  const key = baseNormalize(name)
  return TEAM_ALIASES.get(key) ?? key
}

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
