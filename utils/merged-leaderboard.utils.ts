/**
 * Merged ranking ("grupos juntos"): a temporary view that puts the members
 * of several groups in one classification. Nothing is stored; each bet keeps
 * its group and shows up as its own row.
 *
 * Pure: shared by the API and the page.
 */
import type { BetRuleDBModel } from '@/types/entities'
import { rankLeaderboard } from '@/utils/ranking.utils'

/** Most groups one view may join (each is a full ranking to compute). */
export const MAX_MERGED_GROUPS = 10

/** Fewest groups that make a merge. */
export const MIN_MERGED_GROUPS = 2

/** `?rules=` value meaning "each bet keeps its own group's points". */
export const OWN_RULES = 'own'

/**
 * Group ids from a comma-separated query value: trimmed, without blanks or
 * repeats, in the given order. Length limits are checked by the caller.
 */
export const parseGroupIds = (raw: string | null | undefined): string[] => {
  if (!raw) return []
  const seen = new Set<string>()
  for (const part of raw.split(',')) {
    const id = part.trim()
    if (id) seen.add(id)
  }
  return Array.from(seen)
}

/** Settings of the extra rules that change a group's totals. */
export interface MergeSpecialSettings {
  bonus: boolean
  kamikaze: boolean
  bonusPoints: number | null
  kamikazeMultiplier: number
  kamikazePenalty: number | null
}

/**
 * What decides how a group's points are counted: its rules (by content, not
 * id or description), its extra rules, and whether its ranking is frozen
 * (frozen totals include the extra rules and may use the group's own final
 * table). Two groups with the same fingerprint score bets the same way.
 */
export const scoringFingerprint = (
  rules: BetRuleDBModel[],
  special: MergeSpecialSettings,
  closed: boolean
): string =>
  JSON.stringify({
    rules: [...rules]
      .sort((a, b) => a.priority - b.priority)
      .map((rule) => ({
        type: rule.ruleType,
        points: rule.points,
        cumulative: Boolean(rule.cumulative),
        ranges: [...(rule.ranges ?? [])]
          .map((range) => [range.rangeStart, range.rangeEnd])
          .sort((a, b) => a[0] - b[0]),
      })),
    bonus: special.bonus ? special.bonusPoints : null,
    kamikaze: special.kamikaze
      ? [special.kamikazeMultiplier, special.kamikazePenalty]
      : null,
    closed,
  })

interface MergeRankable {
  username: string
  groupName: string
  totalScore: number
  score: { score: number }[]
}

/**
 * Ranks rows that may come from groups with different rules. Only the total
 * is comparable then (the per-rule tie-break would compare unrelated
 * rules), so equal totals share the position (1, 1, 3) and the name, then
 * the group, only order the display.
 */
const rankByTotal = <T extends MergeRankable>(
  entries: T[]
): (T & { position: number })[] => {
  const sorted = [...entries].sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      a.username.localeCompare(b.username) ||
      a.groupName.localeCompare(b.groupName)
  )
  const ranked: (T & { position: number })[] = []
  sorted.forEach((entry, index) => {
    const previous = ranked[index - 1]
    const position =
      previous && previous.totalScore === entry.totalScore
        ? previous.position
        : index + 1
    ranked.push({ ...entry, position })
  })
  return ranked
}

/**
 * Merged ranking order. With comparable scoring (same rules everywhere, or
 * everyone re-scored with one group's rules) it is exactly the group
 * ranking's order and tie-break; otherwise it ranks by total only.
 */
export const rankMergedEntries = <T extends MergeRankable>(
  entries: T[],
  comparable: boolean
): (T & { position: number })[] =>
  comparable ? rankLeaderboard(entries) : rankByTotal(entries)

/** Unique key of a merged row: the same person can bet in several groups. */
export const mergedEntryKey = (entry: { groupId: string; userId: string }) =>
  `${entry.groupId}:${entry.userId}`
