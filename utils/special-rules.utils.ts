/**
 * Score entries of the extra rules (bonus, kamikaze) are not scoring rules:
 * they have no rule row, no ranges and no per-team positions. Code that
 * reads `score` rule by rule (comparison, breakdown) skips them.
 */
export const SPECIAL_RULE_ID_PREFIX = 'SPECIAL_'

export const isSpecialRuleId = (ruleId: string): boolean =>
  ruleId.startsWith(SPECIAL_RULE_ID_PREFIX)

/** Score entries that belong to real scoring rules only. */
export const withoutSpecialEntries = <T extends { ruleId: string }>(
  score: T[]
): T[] => score.filter((entry) => !isSpecialRuleId(entry.ruleId))
