/**
 * API Request/Response Models - Contracts with external APIs
 * Organized by domain and data flow direction
 */

import { type RuleTypeEnum } from '@/constants/constants'
import {
  type CurrentRequestBetGroup,
  type LeaderboardEntry,
} from '@/types/domain'
import { type GroupAchievements } from '@/utils/achievements.utils'
import { type SecondHalfStatus } from '@/utils/second-half.utils'

// ============================================================================
// SEASON MODELS
// ============================================================================

/**
 * Season representation from SofaScore API
 */
export interface SeasonAPIResponse {
  id: number
  year: string
  name: string
  editor: boolean
}

/**
 * Active betting season from the Brazuerao API
 */
export interface ActiveSeasonAPIResponse {
  year: number
  status: 'UPCOMING' | 'OPEN' | 'LOCKED' | 'FINISHED'
  betsCloseAt: string
}

/**
 * Season row from the seasons list endpoint
 */
export interface SeasonSummaryAPIResponse {
  year: number
  status: ActiveSeasonAPIResponse['status']
  betsCloseAt: string
  closedAt: string | null
}

/**
 * One season of a group's history
 */
export interface GroupHistoryEntryAPIResponse {
  year: number
  seasonStatus: ActiveSeasonAPIResponse['status']
  closed: boolean
  deadlineAt: string
  participants: number
  winners: { userId: string; username: string; totalScore: number }[]
  /** Everyone tied for last place: who pays. Older APIs omit it. */
  payers?: { userId: string; username: string; totalScore: number }[]
  me: { position: number; totalScore: number } | null
}

/** One entry of the admin log. */
export interface AdminActionEntryAPIResponse {
  id: string
  /** See constants/admin-actions.constants.ts. */
  action: string
  actorName: string | null
  targetName: string | null
  season: number | null
  details: unknown
  createdAt: string
}

/** A row of the merged ranking: one bet, tagged with its group. */
export type MergedLeaderboardEntry = LeaderboardEntry & { groupName: string }

/** A group taking part in a merged ranking. */
export interface MergedLeaderboardGroup {
  groupId: string
  name: string
  participants: number
  /** Bets visible to everyone (deadline passed or season closed). */
  revealed: boolean
  /** Ranking frozen for the season. */
  closed: boolean
}

/** Temporary ranking joining several groups (nothing is stored). */
export interface MergedLeaderboardAPIResponse {
  season: number
  /** Group whose rules re-scored every bet; null: each keeps its own points. */
  rulesGroupId: string | null
  /** Totals measured the same way (same scoring, or re-scored). */
  comparable: boolean
  /** Every group counts points the same way already. */
  sameScoring: boolean
  /** Re-scoring allowed: every group's bets are revealed. */
  canRescore: boolean
  groups: MergedLeaderboardGroup[]
  entries: MergedLeaderboardEntry[]
}

/** One row of the second-half mini-bolão ranking. */
export interface SecondHalfEntryAPIResponse {
  userId: string
  username: string
  /** Empty for others until the mini-bolão deadline. */
  predictions: string[]
  totalScore: number
  score: ScoreEntryAPIResponse[]
  /** Shared on ties (1, 1, 3). */
  position: number
}

/** A group's second-half mini-bolão in one season. */
export interface SecondHalfOverviewAPIResponse {
  groupId: string
  groupName: string
  season: number
  status: SecondHalfStatus
  deadlineAt: string | null
  mainDeadlineAt: string | null
  /** Everybody's bet is public (deadline passed). */
  revealed: boolean
  viewer: {
    isMember: boolean
    /** Member and the window is open. */
    canBet: boolean
    bet: string[] | null
  }
  ranking: SecondHalfEntryAPIResponse[]
  /** False when the league table could not be read (ranking left empty). */
  tableAvailable: boolean
}

/** Medals and Hall of Fame of a group (closed seasons only). */
export type GroupAchievementsAPIResponse = GroupAchievements & {
  groupId: string
}

export interface GroupHistoryAPIResponse {
  groupId: string
  name: string
  seasons: GroupHistoryEntryAPIResponse[]
}

/**
 * Wrapper for seasons endpoint response
 */
export interface SeasonsAPIResponse {
  seasons: {
    id: number
    year: number
    name: string
  }[]
}

// ============================================================================
// STANDINGS & LEAGUE MODELS
// ============================================================================

/**
 * Team position information in league standings
 */
export interface TeamPositionAPIResponse {
  position: number
  played: number
  name: string
  shield?: string
}

// ============================================================================
// BET & PREDICTION MODELS
// ============================================================================

/**
 * Request model for saving bets to Brazuerao API
 */
export interface BetBrazueraoAPIRequest {
  username: string
  classification: string[]
}

/**
 * User bet response from API
 */
export interface UserBetAPIResponse {
  id: string
  userId: string
  groupId: string | null
  predictions: string[]
  season: number
  createdAt: Date
  updatedAt: Date
}

/**
 * Current requests for bet response from API
 */
export type CurrentRequestBetGroupAPIResponse = CurrentRequestBetGroup & {}

// ============================================================================
// SCORING & RULES MODELS
// ============================================================================

/**
 * Scoring rule definition from API
 */
export interface RulesAPIResponse {
  id: string
  ruleType: RuleTypeEnum
  description: string
  points: number
  priority: number
  ranges?: {
    rangeStart: number
    rangeEnd: number
  }[]
  isDefault: boolean
  isActive: boolean
  createdAt: Date
  /** Teams scored by this rule also score in later rules (legacy seasons). */
  cumulative?: boolean
}

/**
 * User score result from scoring calculation
 */
export interface UserScoreAPIResponse {
  groupId: string
  score: ScoreEntryAPIResponse[]
}
export interface ScoreEntryAPIResponse {
  ruleId: string
  score: number
  teams: string[]
}

/**
 * Final table a group's season was scored against. Only present once the
 * group's ranking is frozen (closed); open seasons get closed: false.
 */
export interface FinalStandingsAPIResponse {
  year: number
  closed: boolean
  /** group: frozen by the group's admin; season: the league-wide table. */
  source: 'group' | 'season' | null
  /** The table was not final yet when the group was finalized by hand. */
  partial: boolean
  table: TeamPositionAPIResponse[]
}

/**
 * The table a group's ranking is scored against: the final one once the
 * group-season is closed, the live one while it is open.
 */
export interface GroupScoringTableAPIResponse {
  year: number
  closed: boolean
  table: TeamPositionAPIResponse[]
}

/** A rule as a group scored it in one season (frozen snapshot). */
export interface SeasonRuleAPIResponse {
  id: string
  ruleType: RuleTypeEnum
  description: string
  points: number
  priority: number
  ranges?: {
    rangeStart: number
    rangeEnd: number
  }[]
  /** Its teams may also score in later rules (legacy frozen seasons). */
  cumulative?: boolean
}

export interface GroupSeasonRulesAPIResponse {
  year: number
  rules: SeasonRuleAPIResponse[]
}
