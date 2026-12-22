/**
 * Domain Models - Business logic and UI data structures
 * Represents entities used within the application layers
 */

import { type RequestStatusEnum } from '@/constants/constants'
import { type RulesAPIResponse } from '@/types/api'
import {
  type RequestStatusDBModel,
  type RoleGroupDBModel,
} from '@/types/entities'

/**
 * Season in the Brazilian football league
 */
export interface Season {
  name: string
  id: number
  year: number
}

/**
 * Team prediction for a specific position in the standings
 */
export interface TeamPrediction {
  teamId: string
  teamName: string
  position: number
  shieldUrl?: string
}

/**
 * User's bet data with predictions and season
 */
export interface BetData {
  predictions: TeamPrediction[]
  season: number
}

/**
 * Single score entry for a user in leaderboard
 */
export interface ScoreEntry {
  ruleId: string
  score: number
  teams: string[]
}

/**
 * Score info for a bet group
 */
export interface ScoryGroupEntry {
  groupId: string
  scores: ScoreEntry[]
}

/**
 * Leaderboard entry with user info and scores
 */
export interface LeaderboardEntry {
  userId: string
  groupId: string
  username: string
  predictions: string[]
  totalScore: number
  score: ScoreEntry[]
  position: number
  /** Extra rules (bonus, kamikaze); absent when the group has none. */
  special?: SpecialBreakdown
}

/**
 * User registration payload
 */
export interface UserRegistration {
  name: string
  email: string
  password: string
}

/**
 * User profile information
 */
export interface UserProfile {
  id: string
  name: string
  email: string
  photoUrl?: string
  createdAt: Date
}

/**
 * User bet group information
 */
export interface UserBetGroup {
  groupId: string
  name: string
  challenge?: string | null
  isPrivate: boolean
  deadlineAt: Date
  allowPublicViewing: boolean
  userId?: string
  roleGroupId?: string
  requestStatusId?: string
  /**
   * True when the viewer owns the group (its creator, or ROOT): may
   * promote/demote admins and delete the group.
   */
  isOwner?: boolean
  /**
   * When the group's active season was finalized (ranking frozen);
   * null/undefined while it is still open.
   */
  seasonClosedAt?: Date | string | null
  /**
   * Extra rules in force for the group's active season (they can differ
   * from season to season and are locked at the deadline).
   */
  bonusRuleEnabled?: boolean
  kamikazeRuleEnabled?: boolean
  /** null = automatic (highest rule value + 1). */
  bonusPoints?: number | null
  /** A correct kamikaze is worth this many times the position's points. */
  kamikazeMultiplier?: number
  /** null = automatic (highest rule value + 1). */
  kamikazePenalty?: number | null
  /** Second-half mini-bolão of the active season (optional). */
  secondHalfEnabled?: boolean
  /** When its bets close (null while off). */
  secondHalfDeadlineAt?: Date | string | null
}

/**
 * User profile information
 */
export type RuleBet = RulesAPIResponse & {}

/**
 * Group role information
 */
export type GroupRole = RoleGroupDBModel & {}

/**
 * Request status information
 */
export type RequestStatus = RequestStatusDBModel & {}

/**
 * Current Requests for bet group information
 */
export interface CurrentRequestBetGroup {
  groupId: string
  userId: string
  username: string | undefined
  email: string | undefined
  requestStatusId: string
  requestStatusDescription: RequestStatusEnum | undefined
  createdAt: Date
  /** Member's role in the group: ADMIN, USER or ROOT. */
  role?: string
  /** True for the member who created the group. */
  isCreator?: boolean
}

export type GroupTabType = 'my-groups' | 'find-groups'

// ============================================================================
// SPECIAL PICKS (bonus favorite team and kamikaze, per group and season)
// ============================================================================

export type SpecialPickKind = 'BONUS' | 'KAMIKAZE'

export interface SpecialPickContest {
  userId: string
  username: string
  reason: string
  createdAt: string
}

export interface SpecialPick {
  id: string
  userId: string
  username: string
  kind: SpecialPickKind
  team: string
  position: number
  /** DENIED: a group admin rejected the bonus pick, it scores 0. */
  status: 'ACTIVE' | 'DENIED'
  denyNote: string | null
  contests: SpecialPickContest[]
}

/** One extra pick of a member and what it is worth in the ranking. */
export interface SpecialLine {
  kind: SpecialPickKind
  team: string
  position: number
  status: 'ACTIVE' | 'DENIED'
  /** Points it adds (or removes). A projection until `final` is true. */
  score: number
  /** Members questioning a bonus pick. */
  contests: number
}

export interface SpecialBreakdown {
  /**
   * False while the season is open: the lines are a projection and are NOT
   * part of `totalScore`. True once frozen: they already are.
   */
  final: boolean
  lines: SpecialLine[]
}

export interface GroupSpecialPicks {
  season: number
  /** Who is asking: `canReview` is true for group admins. */
  viewer: { userId: string; canReview: boolean }
  flags: { bonus: boolean; kamikaze: boolean }
  /** Points in force: bonus pays `bonusPoints`; kamikaze is x`kamikazeMultiplier` or -`kamikazePenalty`. */
  config: {
    bonusPoints: number
    kamikazeMultiplier: number
    kamikazePenalty: number
  }
  deadlineAt: string | null
  closedAt: string | null
  picks: SpecialPick[]
}

/**
 * Extra-rule settings of a group for the active season, as sent to the API.
 * Any subset: omitted fields stay as they are. `null` points = automatic
 * (highest rule value + 1).
 */
export interface GroupSpecialSettings {
  bonusRuleEnabled?: boolean
  kamikazeRuleEnabled?: boolean
  bonusPoints?: number | null
  kamikazeMultiplier?: number
  kamikazePenalty?: number | null
  /** Second-half mini-bolão (edit only). */
  secondHalfEnabled?: boolean
  secondHalfDeadlineAt?: Date | string | null
}
