import { RuleTypeEnum } from '@/constants/constants'
import type { LeaderboardEntry } from '@/types/domain'

export const isChampionRule = (ruleType?: string) =>
  ruleType === RuleTypeEnum.champion

export const findScore = (entry: LeaderboardEntry, ruleId: string) =>
  entry.score.find((score) => score.ruleId === ruleId)

export const formatPts = (value: number) =>
  `${value} ${Math.abs(value) === 1 ? 'pt' : 'pts'}`

export const initialsOf = (name?: string | null) =>
  (name ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase() || '?'

/** Rank badge: gold, silver and bronze for the podium, neutral below. */
export function rankBadgeClass(position: number): string {
  if (position === 1)
    return 'bg-gradient-to-br from-yellow-300 to-yellow-600 text-primary-900 shadow-[0_0_16px_rgba(250,204,21,0.35)]'
  if (position === 2)
    return 'bg-gradient-to-br from-gray-100 to-gray-400 text-primary-900'
  if (position === 3)
    return 'bg-gradient-to-br from-orange-300 to-orange-600 text-white'
  return 'bg-white/10 text-gray-200'
}

/** Ring around podium avatars. */
export function rankRingClass(position: number): string {
  if (position === 1) return 'from-yellow-300 to-yellow-600'
  if (position === 2) return 'from-gray-100 to-gray-400'
  return 'from-orange-300 to-orange-600'
}

export const ordinal = (position: number) => `${position}º`
