/**
 * Group ranking order (pure: safe on the server and in the browser, so the
 * "what if" simulator ranks exactly like the API).
 */

interface RankableEntry {
  username: string
  totalScore: number
  score: { score: number }[]
}

const ruleScoreAt = (entry: RankableEntry, index: number) =>
  entry.score[index]?.score || 0

/** Total first, then each rule in priority order, then name. */
const compareEntries = (a: RankableEntry, b: RankableEntry) => {
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore

  for (let i = 0; i < Math.max(a.score.length, b.score.length); i++) {
    const diff = ruleScoreAt(b, i) - ruleScoreAt(a, i)
    if (diff !== 0) return diff
  }

  return a.username.localeCompare(b.username)
}

/** Truly tied: same total AND same score on every rule. */
const isSameScore = (a: RankableEntry, b: RankableEntry) => {
  if (a.totalScore !== b.totalScore) return false
  for (let i = 0; i < Math.max(a.score.length, b.score.length); i++) {
    if (ruleScoreAt(a, i) !== ruleScoreAt(b, i)) return false
  }
  return true
}

/**
 * Sorts and assigns positions using the SAME criteria as the tie-break, so a
 * user ahead on any rule never shares a position (competition ranking:
 * 1, 1, 3). The alphabetical fallback only orders the display.
 */
export const rankLeaderboard = <T extends RankableEntry>(
  entries: T[]
): (T & { position: number })[] => {
  const sorted = [...entries].sort(compareEntries)
  const ranked: (T & { position: number })[] = []

  sorted.forEach((entry, index) => {
    const previous = ranked[index - 1]
    const position =
      previous && isSameScore(previous, entry) ? previous.position : index + 1
    ranked.push({ ...entry, position })
  })

  return ranked
}
