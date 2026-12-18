import { type LeaderboardEntry, type RuleBet } from '@/types/domain'

export interface SummaryStats {
  totalScore: number
  championCorrect: boolean
  exactPositions: number
  zoneMatches: number
}

/** A rule shown as a column/stat: season snapshot or the current rule. */
export interface LeaderboardColumnRule {
  id: string
  ruleType: string
  description: string
  points: number
  priority?: number
  cumulative?: boolean
}

export interface LeaderboardRowProps {
  entry: LeaderboardEntry
  index: number
  isExpanded: boolean
  isExpired: boolean
  isCurrentUser: boolean
  selectedGroup: string
  /** Rules of the group in the season being viewed (one column each). */
  columns: LeaderboardColumnRule[]
  /** CSS grid-template-columns shared by the header and the rows. */
  gridTemplate: string
  /** Leader's total, to show how far each player is. */
  leaderScore: number
  onToggle: (userId: string) => void
  getRuleByRuleId: (ruleId: string) => RuleBet | undefined
}
