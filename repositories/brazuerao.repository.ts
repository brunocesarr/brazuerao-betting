import { predictionSchema } from '@/helpers/schemas'
import { prisma } from '@/lib/prisma'
import { getActiveSeasonYear } from '@/lib/season'
import { getStandings } from '@/lib/standings'
import {
  getFrozenLeaderboard,
  getGroupSeasonRules,
} from '@/repositories/group-season.repository'
import {
  getAllRequestStatus,
  getCurrentRequestsByGroupId,
  updateRequestStatus,
} from '@/repositories/request-status.repository'
import { getAllGroupRoles } from '@/repositories/roles-repository'
import { getAllBetRules } from '@/repositories/rules.repository'
import {
  createNewBetGroup,
  deleteBetGroup,
  getAllGroups,
  getUserGroups,
  joinBetGroup,
  unfollowBetGroup,
} from '@/repositories/user-bet-group.repository'
import {
  createUserBet,
  getUserBets,
  getUserBetsByGroupId,
} from '@/repositories/user-bet.repository'
import {
  createUser,
  existsUser,
  getUserById,
} from '@/repositories/user.repository'
import { calculateScore } from '@/services/scoring.service'
import { ScoreEntryAPIResponse, TeamPositionAPIResponse } from '@/types/api'

// MARK: - Score
const getUserScore = async (
  userId: string,
  season?: number
): Promise<{ groupId: string | null; score: ScoreEntryAPIResponse[] }[]> => {
  try {
    const year = season ?? (await getActiveSeasonYear())
    const userBets = await getUserBets(userId, year)

    // No bets that season: nothing to score, and no table needed (a season
    // with no table available would otherwise fail the whole request).
    if (userBets.length === 0) return []

    const [brazilianLeague, rules] = await Promise.all([
      getStandings(year),
      getAllBetRules(),
    ])

    return await Promise.all(
      userBets.map(async (userBet) => {
        const predictions = predictionSchema.parse(userBet.predictions)
        // Score with the rules frozen for that group and year, so a season
        // already played never changes when global rules are edited.
        const betRules = userBet.groupId
          ? await getGroupSeasonRules(userBet.groupId, year)
          : rules
        return {
          groupId: userBet.groupId,
          score: calculateScore(predictions, betRules, brazilianLeague),
        }
      })
    )
  } catch (error) {
    console.error('Get user score error:', error)
    throw error
  }
}

/**
 * Scores a group's bets for a season against a league table. Pass `standings`
 * to score against a fixed table (used when closing a season); otherwise the
 * table is resolved for the season.
 */
const computeLeaderboard = async (
  groupId: string,
  season: number,
  standings?: TeamPositionAPIResponse[]
) => {
  try {
    const userBets = await getUserBetsByGroupId(groupId, season)

    if (userBets.length === 0) {
      return []
    }

    const [brazilianLeague, rules, userInfos] = await Promise.all([
      standings ?? getStandings(season),
      getGroupSeasonRules(groupId, season),
      prisma.user.findMany({
        where: { id: { in: userBets.map((userBet) => userBet.userId) } },
      }),
    ])

    const mapped = userBets
      .map((userBet) => {
        const predictions = predictionSchema.parse(userBet.predictions)
        const score = calculateScore(predictions, rules, brazilianLeague)
        const userInfo = userInfos.find((info) => info.id === userBet.userId)
        if (!userInfo) return null
        return {
          userId: userInfo.id,
          username: userInfo?.name,
          groupId: userBet.groupId,
          predictions,
          totalScore: score.reduce((total, item) => total + item.score, 0),
          score,
        }
      })
      .filter((userBet) => userBet) as Array<{
      userId: string
      username: string
      groupId: string
      predictions: string[]
      totalScore: number
      score: { ruleId: string; score: number; teams: string[] }[]
    }>

    mapped.sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore

      for (let i = 0; i < Math.max(a.score.length, b.score.length); i++) {
        const scoreA = a.score[i]?.score || 0
        const scoreB = b.score[i]?.score || 0
        if (scoreA !== scoreB) return scoreB - scoreA
      }

      return a.username.localeCompare(b.username)
    })

    const results: Array<{
      userId: string
      username: string
      groupId: string
      predictions: string[]
      totalScore: number
      score: { ruleId: string; score: number; teams: string[] }[]
      position: number
    }> = []

    let currentPosition = 1
    let prevTotal: number | null = null
    let prevCoreScore: number | null = null

    for (let i = 0; i < mapped.length; i++) {
      const item = mapped[i]
      const coreScore = item.score[0]?.score || 0

      if (
        prevTotal !== null &&
        item.totalScore === prevTotal &&
        coreScore === prevCoreScore
      ) {
        results.push({ ...item, position: currentPosition })
      } else {
        currentPosition = i + 1
        results.push({ ...item, position: currentPosition })
        prevTotal = item.totalScore
        prevCoreScore = coreScore
      }
    }

    return results
  } catch (error) {
    console.error('Get group score error:', error)
    throw error
  }
}

/**
 * Group ranking for a season. Closed seasons return the frozen results;
 * open ones are computed live.
 */
const getLeaderboard = async (groupId: string, season: number) => {
  const frozen = await getFrozenLeaderboard(groupId, season)
  if (frozen) return frozen
  return computeLeaderboard(groupId, season)
}

export {
  computeLeaderboard,
  createNewBetGroup,
  createUser,
  createUserBet,
  deleteBetGroup,
  existsUser,
  getAllBetRules,
  getAllGroupRoles,
  getAllGroups,
  getAllRequestStatus,
  getCurrentRequestsByGroupId,
  getLeaderboard,
  getUserBets,
  getUserById,
  getUserGroups,
  getUserScore,
  joinBetGroup,
  unfollowBetGroup,
  updateRequestStatus as updateUserBetGroup,
}
