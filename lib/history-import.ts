import {
  rankLeaderboard,
  type LeaderboardEntry,
} from '@/repositories/brazuerao.repository'
import { calculateScore } from '@/services/scoring.service'
import { type TeamPositionAPIResponse } from '@/types/api'
import { type BetRuleDBModel } from '@/types/entities'
import { normalizeTeamName } from '@/utils/team-name.utils'

/** Per rule type, what differed that year from the rules of --rules-from. */
export interface RuleOverride {
  points?: number
  /** Teams scored by the rule may also score in later rules. */
  cumulative?: boolean
}

export type RuleOverrides = Partial<Record<string, RuleOverride>>

/** One past season as typed in the spreadsheet. */
export interface HistoryYear {
  year: number
  /** Final table, champion first, in the app's (Globo Esporte) spelling. */
  standings: string[]
  /** Participant -> predicted order, names as typed in the spreadsheet. */
  bets: Record<string, string[]>
  /** Scoring that differed that year (e.g. the legacy cumulative champion). */
  ruleOverrides?: RuleOverrides
}

/** Spreadsheet spelling -> table spelling. */
export type TeamAliases = Record<string, string>

export interface ValidatedBet {
  participant: string
  /** Same teams as the table, table spelling, predicted order. */
  predictions: string[]
}

export interface ValidatedYear {
  year: number
  table: TeamPositionAPIResponse[]
  bets: ValidatedBet[]
  /** Scoring that differed that year (e.g. the legacy cumulative champion). */
  ruleOverrides?: RuleOverrides
}

/** Every problem found, so the spreadsheet can be fixed in one pass. */
export class HistoryDataError extends Error {
  readonly problems: string[]

  constructor(problems: string[]) {
    super(`Dados inválidos:\n- ${problems.join('\n- ')}`)
    this.name = 'HistoryDataError'
    this.problems = problems
  }
}

/** A finished double round-robin table (everyone played 2 * (n - 1)). */
export const toStandingsTable = (
  standings: string[]
): TeamPositionAPIResponse[] =>
  standings.map((name, index) => ({
    position: index + 1,
    played: 2 * (standings.length - 1),
    name,
  }))

/**
 * Maps any spelling to the table spelling. Aliases only apply to teams in
 * this year's table, so a team that did not play that year is reported.
 */
const makeResolver = (teams: string[], aliases: TeamAliases) => {
  const byKey = new Map(teams.map((team) => [normalizeTeamName(team), team]))

  Object.entries(aliases).forEach(([alias, canonical]) => {
    const target = byKey.get(normalizeTeamName(canonical))
    const key = normalizeTeamName(alias)
    if (target && !byKey.has(key)) byKey.set(key, target)
  })

  return (name: string) => byKey.get(normalizeTeamName(name)) ?? null
}

/**
 * Checks that the table is sound and that every bet is an ordering of
 * exactly the table's teams. Throws HistoryDataError listing all problems.
 */
export function validateYear(
  data: HistoryYear,
  aliases: TeamAliases
): ValidatedYear {
  const { year, standings } = data
  const problems: string[] = []

  const keys = standings.map(normalizeTeamName)
  if (standings.length < 2 || standings.length % 2 !== 0) {
    problems.push(`${year}: tabela com ${standings.length} times`)
  }
  if (new Set(keys).size !== keys.length) {
    problems.push(`${year}: tabela com time repetido`)
  }

  Object.entries(data.ruleOverrides ?? {}).forEach(([ruleType, override]) => {
    const points = override?.points
    if (points !== undefined && (!Number.isInteger(points) || points < 0)) {
      problems.push(`${year}: pontos inválidos para ${ruleType} (${points})`)
    }
  })

  const resolve = makeResolver(standings, aliases)

  const bets = Object.entries(data.bets).map(([participant, raw]) => {
    const label = `${year} ${participant}`
    const seenAt = new Map<string, number>()
    const predictions: string[] = []

    raw.forEach((name, index) => {
      const team = resolve(name)
      if (!team) {
        problems.push(
          `${label}: "${name}" (${index + 1}º) não disputou ${year} ou não foi reconhecido`
        )
        return
      }
      const previous = seenAt.get(team)
      if (previous !== undefined) {
        problems.push(
          `${label}: ${team} repetido (${previous + 1}º e ${index + 1}º)`
        )
        return
      }
      seenAt.set(team, index)
      predictions.push(team)
    })

    if (raw.length !== standings.length) {
      problems.push(
        `${label}: ${raw.length} times (esperado ${standings.length})`
      )
    }
    const missing = standings.filter((team) => !seenAt.has(team))
    if (missing.length > 0) {
      problems.push(`${label}: faltando ${missing.join(', ')}`)
    }

    return { participant, predictions }
  })

  if (problems.length > 0) throw new HistoryDataError(problems)
  return {
    year,
    table: toStandingsTable(standings),
    bets,
    ruleOverrides: data.ruleOverrides,
  }
}

/** validateYear for every year, reporting the problems of all of them. */
export function validateHistory(
  years: HistoryYear[],
  aliases: TeamAliases
): ValidatedYear[] {
  const problems: string[] = []
  const validated: ValidatedYear[] = []

  years.forEach((year) => {
    try {
      validated.push(validateYear(year, aliases))
    } catch (error) {
      if (!(error instanceof HistoryDataError)) throw error
      problems.push(...error.problems)
    }
  })

  if (problems.length > 0) throw new HistoryDataError(problems)
  return validated
}

/**
 * Copy of `rules` with `overrides` applied by rule type. Never mutates the
 * input; works for scoring rules and for the frozen rules snapshot.
 */
export function withRuleOverrides<
  T extends { ruleType: string; points: number },
>(rules: T[], overrides?: RuleOverrides): T[] {
  if (!overrides) return rules
  return rules.map((rule) => {
    const override = overrides[rule.ruleType]
    if (!override) return rule
    return {
      ...rule,
      ...(override.points !== undefined ? { points: override.points } : {}),
      ...(override.cumulative !== undefined
        ? { cumulative: override.cumulative }
        : {}),
    } as T
  })
}

/** Rule types in `overrides` that `rules` does not have (likely a typo). */
export function unknownRuleTypes(
  rules: { ruleType: string }[],
  overrides?: RuleOverrides
): string[] {
  const known = new Set(rules.map((rule) => rule.ruleType))
  return Object.keys(overrides ?? {}).filter((ruleType) => !known.has(ruleType))
}

export interface HistoryParticipant {
  userId: string
  username: string
}

/**
 * Scores a year exactly like the app (calculateScore + rankLeaderboard,
 * same tie-breaks). Pass the rules of that year (see withRulePoints).
 */
export function scoreYear(
  data: ValidatedYear,
  rules: BetRuleDBModel[],
  groupId: string,
  identify: (participant: string) => HistoryParticipant
): LeaderboardEntry[] {
  return rankLeaderboard(
    data.bets.map(({ participant, predictions }) => {
      const { userId, username } = identify(participant)
      const score = calculateScore(predictions, rules, data.table)
      return {
        userId,
        username,
        groupId,
        predictions,
        score,
        totalScore: score.reduce((total, rule) => total + rule.score, 0),
      }
    })
  )
}

export interface SkippedParticipant {
  participant: string
  reason: string
}

/**
 * Keeps only the bets `reasonToSkip` accepts (returns null). Used to load
 * approved members of the group only, like the live ranking.
 */
export function filterParticipants(
  data: ValidatedYear,
  reasonToSkip: (participant: string) => string | null
): { year: ValidatedYear; skipped: SkippedParticipant[] } {
  const skipped: SkippedParticipant[] = []
  const bets = data.bets.filter(({ participant }) => {
    const reason = reasonToSkip(participant)
    if (reason) skipped.push({ participant, reason })
    return reason === null
  })
  return { year: { ...data, bets }, skipped }
}

/**
 * True when a stored final table has the same teams in the same positions
 * (spelling-insensitive; shields and other fields are ignored).
 */
export function sameStandings(
  stored: unknown,
  table: TeamPositionAPIResponse[]
): boolean {
  if (!Array.isArray(stored) || stored.length !== table.length) return false

  const key = (team: { position?: unknown; name?: unknown }) =>
    `${Number(team?.position)}|${normalizeTeamName(String(team?.name ?? ''))}`
  const serialize = (teams: { position?: unknown; name?: unknown }[]) =>
    teams.map(key).sort().join(';')

  return serialize(stored) === serialize(table)
}

/**
 * Resolves --exclude tokens (spreadsheet names or e-mails, case- and
 * accent-insensitive) to spreadsheet participants. Unknown tokens are
 * returned, so a typo never silently loads someone.
 */
export function resolveExclusions(
  tokens: string[],
  participants: string[],
  emails: Record<string, string>
): { excluded: Set<string>; unknown: string[] } {
  // normalizeTeamName is a generic accent/case/space normalizer.
  const byKey = new Map<string, string>()
  participants.forEach((participant) => {
    byKey.set(normalizeTeamName(participant), participant)
    const email = emails[participant]?.trim()
    if (email) byKey.set(normalizeTeamName(email), participant)
  })

  const excluded = new Set<string>()
  const unknown: string[] = []
  tokens
    .map((token) => token.trim())
    .filter(Boolean)
    .forEach((token) => {
      const participant = byKey.get(normalizeTeamName(token))
      if (participant) excluded.add(participant)
      else unknown.push(token)
    })

  return { excluded, unknown }
}
