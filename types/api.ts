/**
 * API Request/Response Models - Contracts with external APIs
 * Organized by domain and data flow direction
 */

import { type RuleTypeEnum } from '@/constants/constants'
import { type CurrentRequestBetGroup } from '@/types/domain'
import { type GroupAchievements } from '@/utils/achievements.utils'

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
