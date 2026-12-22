import {
  baseNormalize,
  normalizeTeamName,
  RAW_TEAM_ALIASES,
} from '@/utils/team-name.utils'

export interface ExistingTeam {
  id: string
  name: string
  aliases: string[]
}

export interface TeamSeedPlan {
  create: { name: string; aliases: string[] }[]
  /** Existing teams that gain aliases (never loses any). */
  addAliases: { id: string; name: string; aliases: string[] }[]
}

/**
 * What `npm run teams:seed` writes: one team per club found in the season
 * team lists and final tables (newest spelling first), plus the built-in
 * aliases. Idempotent and additive: existing teams keep everything they
 * have and only gain built-in aliases they lack; a club already registered
 * under any of its spellings is not created again.
 */
export function planTeamSeed(
  existing: ExistingTeam[],
  /** Team names, newest season first. */
  seasonNames: string[]
): TeamSeedPlan {
  const builtInByCanonical = new Map<string, string[]>()
  const canonicalSpelling = new Map<string, string>()
  for (const [alias, canonical] of Object.entries(RAW_TEAM_ALIASES)) {
    const key = baseNormalize(canonical)
    canonicalSpelling.set(key, canonical)
    builtInByCanonical.set(key, [...(builtInByCanonical.get(key) ?? []), alias])
  }

  // Every spelling an existing team answers to -> that team.
  const owner = new Map<string, ExistingTeam>()
  for (const team of existing) {
    for (const value of [team.name, ...team.aliases]) {
      owner.set(normalizeTeamName(value), team)
    }
  }

  // Clubs to consider: built-in canonicals + names seen in seasons.
  const clubs = new Map<string, string>()
  for (const [key, spelling] of canonicalSpelling) clubs.set(key, spelling)
  for (const name of seasonNames) {
    const key = normalizeTeamName(name)
    if (!clubs.has(key)) clubs.set(key, name.trim())
  }

  const plan: TeamSeedPlan = { create: [], addAliases: [] }
  for (const [key, spelling] of clubs) {
    const builtIn = builtInByCanonical.get(key) ?? []
    const team = owner.get(key)
    if (!team) {
      plan.create.push({ name: spelling, aliases: builtIn })
      continue
    }
    const has = new Set([team.name, ...team.aliases].map(baseNormalize))
    const missing = builtIn.filter((alias) => !has.has(baseNormalize(alias)))
    if (missing.length > 0) {
      plan.addAliases.push({
        id: team.id,
        name: team.name,
        aliases: [...team.aliases, ...missing],
      })
    }
  }
  return plan
}
