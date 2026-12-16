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
