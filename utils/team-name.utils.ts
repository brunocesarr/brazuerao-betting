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

export const baseNormalize = (name: string) =>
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
 * (lib/bet-team-guard.ts). New spellings are added by site admins on
 * /admin/teams (Team table, no deploy needed); this list is the fallback.
 */
export const RAW_TEAM_ALIASES: Record<string, string> = {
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

const BUILT_IN_ALIASES = new Map(
  Object.entries(RAW_TEAM_ALIASES).map(([alias, canonical]) => [
    baseNormalize(alias),
    baseNormalize(canonical),
  ])
)

/**
 * Aliases registered at runtime from the Team table (edited by site admins
 * without a deploy). They are added on top of the built-in list above,
 * which stays as the fallback when the database has none.
 */
let registeredAliases = new Map<string, string>()

/**
 * Replaces the runtime aliases with `pairs` of [alternative spelling,
 * canonical name]. Called by the server after reading the Team table and by
 * the browser after receiving the list from the API.
 */
export function registerTeamAliases(pairs: [string, string][]) {
  registeredAliases = new Map(
    pairs
      .map(([alias, canonical]) => [
        baseNormalize(alias),
        baseNormalize(canonical),
      ])
      .filter(([alias, canonical]) => alias && canonical && alias !== canonical)
      .map(([alias, canonical]) => [alias, canonical] as [string, string])
  )
}

export const normalizeTeamName = (name: string) => {
  const key = baseNormalize(name)
  return registeredAliases.get(key) ?? BUILT_IN_ALIASES.get(key) ?? key
}

/** "Athletico-PR" -> "athletico-pr" (Team.slug). */
export const slugifyTeamName = (name: string) =>
  baseNormalize(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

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
