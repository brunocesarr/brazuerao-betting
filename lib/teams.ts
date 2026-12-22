import { prisma } from '@/lib/prisma'
import {
  baseNormalize,
  RAW_TEAM_ALIASES,
  registerTeamAliases,
  slugifyTeamName,
} from '@/utils/team-name.utils'
import { type Team } from '@prisma/client'

/** How long an instance trusts the aliases it read from the database. */
const ALIASES_TTL_MS = 60_000

let loadedAt = 0
let loading: Promise<void> | null = null
let warned = false

/** [alternative spelling, canonical name] for every alias in the Team table. */
export const aliasPairsOf = (
  teams: Pick<Team, 'name' | 'aliases'>[]
): [string, string][] =>
  teams.flatMap((team) =>
    team.aliases.map((alias): [string, string] => [alias, team.name])
  )

/**
 * Loads the Team table's aliases into normalizeTeamName (at most once a
 * minute per instance). Never throws: without the database the built-in
 * list keeps working, as before.
 */
export async function ensureTeamAliases(force = false): Promise<void> {
  if (!force && Date.now() - loadedAt < ALIASES_TTL_MS) return
  if (loading) return loading

  loading = (async () => {
    try {
      if (!prisma.team) return
      const teams = await prisma.team.findMany({
        select: { name: true, aliases: true },
      })
      registerTeamAliases(aliasPairsOf(teams))
      loadedAt = Date.now()
    } catch (error) {
      if (!warned) {
        console.warn('[teams] could not load aliases, using built-in:', error)
        warned = true
      }
    } finally {
      loading = null
    }
  })()
  return loading
}

export const slugify = slugifyTeamName

export interface TeamInput {
  name: string
  slug?: string
  sofascoreId?: number | null
  aliases: string[]
}

export class TeamConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TeamConflictError'
  }
}

export class TeamNotFoundError extends Error {
  constructor() {
    super('Team not found')
    this.name = 'TeamNotFoundError'
  }
}

const keysOf = (team: Pick<Team, 'name' | 'aliases'>) =>
  new Set([team.name, ...team.aliases].map(baseNormalize))

/**
 * An alias may never point two clubs to the same name: every spelling of
 * a team (name or alias) must be free in the other teams and must not be
 * a built-in alias of another club.
 */
export function findTeamConflict(
  input: Pick<TeamInput, 'name' | 'aliases'>,
  others: Pick<Team, 'name' | 'aliases'>[]
): string | null {
  const mine = keysOf({ name: input.name, aliases: input.aliases })
  for (const other of others) {
    const theirs = keysOf(other)
    for (const key of mine) {
      if (theirs.has(key)) {
        return `"${[input.name, ...input.aliases].find((value) => baseNormalize(value) === key)}" já é um nome de ${other.name}`
      }
    }
  }

  const ownName = baseNormalize(input.name)
  for (const [alias, canonical] of Object.entries(RAW_TEAM_ALIASES)) {
    const aliasKey = baseNormalize(alias)
    const canonicalKey = baseNormalize(canonical)
    if (
      mine.has(aliasKey) &&
      canonicalKey !== ownName &&
      !mine.has(canonicalKey)
    ) {
      return `"${alias}" já é um apelido de ${canonical}`
    }
  }
  return null
}

/** Trims, drops empties, the team's own name and duplicates. */
export const cleanAliases = (name: string, aliases: string[]) => {
  const own = baseNormalize(name)
  const seen = new Set<string>()
  return aliases
    .map((alias) => alias.trim().replace(/\s+/g, ' '))
    .filter((alias) => {
      const key = baseNormalize(alias)
      if (!key || key === own || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

export async function listTeams() {
  return prisma.team.findMany({ orderBy: { name: 'asc' } })
}

/** Creates or updates a team (id given = update), checking conflicts. */
export async function saveTeam(input: TeamInput, id?: string) {
  const name = input.name.trim().replace(/\s+/g, ' ')
  const aliases = cleanAliases(name, input.aliases)
  const slug = slugify(input.slug?.trim() || name)
  if (!slug) throw new TeamConflictError('Nome inválido')

  const saved = await prisma.$transaction(async (tx) => {
    if (id && !(await tx.team.findUnique({ where: { id } }))) {
      throw new TeamNotFoundError()
    }
    const others = await tx.team.findMany({
      where: id ? { id: { not: id } } : {},
      select: { name: true, aliases: true, slug: true, sofascoreId: true },
    })
    if (others.some((other) => other.slug === slug)) {
      throw new TeamConflictError(`O identificador "${slug}" já está em uso`)
    }
    if (
      input.sofascoreId != null &&
      others.some((other) => other.sofascoreId === input.sofascoreId)
    ) {
      throw new TeamConflictError('Esse ID do SofaScore já é de outro time')
    }
    const conflict = findTeamConflict({ name, aliases }, others)
    if (conflict) throw new TeamConflictError(conflict)

    const data = {
      name,
      slug,
      aliases,
      sofascoreId: input.sofascoreId ?? null,
    }
    return id
      ? tx.team.update({ where: { id }, data })
      : tx.team.create({ data })
  })

  await ensureTeamAliases(true)
  return saved
}

export async function deleteTeam(id: string) {
  const team = await prisma.team.findUnique({ where: { id } })
  if (!team) throw new TeamNotFoundError()
  await prisma.team.delete({ where: { id } })
  await ensureTeamAliases(true)
  return team
}
