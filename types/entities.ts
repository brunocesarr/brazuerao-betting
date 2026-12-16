/**
 * Database Entity Models - Representations of records from SQLite
 * Matches the Prisma schema structure
 */

import { type RequestStatusEnum } from '@/constants/constants'
import { type Prisma } from '@prisma/client'

// ============================================================================
// BET ENTITY
// ============================================================================

/**
 * User bet stored in database
 * Represents a user's predictions for a specific season
 */
export interface UserBetDBModel {
  id: string
  userId: string
  groupId: string | null
  predictions: Prisma.JsonValue
  season: number
  createdAt: Date
  updatedAt: Date
}

// ============================================================================
// SCORING RULE ENTITY
// ============================================================================

/**
 * Scoring rule from database
 * Defines how points are calculated based on prediction accuracy
 */
export interface BetRuleDBModel {
  id: string
  ruleType: string
  description: string
  points: number
  priority: number
  ranges?: {
    rangeStart: number
    rangeEnd: number
  }[]
  isActive: boolean
  createdAt: Date
  /**
   * Teams scored by this rule may also score in later rules. Set only in
   * frozen season snapshots (legacy 2023-2025 champion: 3 + 2 for the exact
   * 1st position); never on ScoringRule rows, so new seasons never inherit it.
   */
  cumulative?: boolean
}

// ============================================================================
// USER ENTITY
// ============================================================================

/**
 * User profile stored in database
 */
export interface UserDBModel {
  id: string
  email: string
  name: string
  password: string
  photoUrl?: string | null
  createdAt: Date
}

// ============================================================================
// GROUP ENTITIES
// ============================================================================

/**
 * Bet group in database
 * Groups bets together for organization/permissions
 */
export interface BetGroupDBModel {
  id: string
  name: string
}

/**
 * Role group in database
 */
export interface RoleGroupDBModel {
  id: string
  name: string
}

/**
 * Request status for user group membership
 */
export interface RequestStatusDBModel {
  id: string
  status: RequestStatusEnum
}

/**
 * User's membership in a bet group
 */
export interface UserBetGroupDBModel {
  groupId: string
  userId: string
  roleGroupId: string
  requestStatusId: string
  createdAt: Date
}
