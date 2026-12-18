import { predictionSchema } from '@/helpers/schemas'
import { prisma } from '@/lib/prisma'
import { getActiveSeasonYear } from '@/lib/season'
import { getStandings } from '@/lib/standings'
import {
  getFrozenLeaderboard,
  getGroupSeasonRules,
  getSpecialRuleSettings,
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
import {
  calculateScore,
  calculateSpecialScore,
  SPECIAL_BONUS_RULE_ID,
  SPECIAL_KAMIKAZE_RULE_ID,
  type SpecialPickInput,
} from '@/services/scoring.service'
import {
  type ScoreEntryAPIResponse,
  type TeamPositionAPIResponse,
} from '@/types/api'
import { type SpecialBreakdown, type SpecialLine } from '@/types/domain'

type RuleScore = { ruleId: string; score: number; teams: string[] }

type ScoredEntry = {
  userId: string
  username: string
  groupId: string
  predictions: string[]
  totalScore: number
  score: RuleScore[]
  special?: SpecialBreakdown
}

export type LeaderboardEntry = ScoredEntry & { position: number }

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

const ruleScoreAt = (entry: ScoredEntry, index: number) =>
  entry.score[index]?.score || 0

/** Total first, then each rule in priority order, then name. */
const compareEntries = (a: ScoredEntry, b: ScoredEntry) => {
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore

  for (let i = 0; i < Math.max(a.score.length, b.score.length); i++) {
    const diff = ruleScoreAt(b, i) - ruleScoreAt(a, i)
    if (diff !== 0) return diff
  }

  return a.username.localeCompare(b.username)
}

/** Truly tied: same total AND same score on every rule. */
const isSameScore = (a: ScoredEntry, b: ScoredEntry) => {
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
export const rankLeaderboard = (entries: ScoredEntry[]): LeaderboardEntry[] => {
  const sorted = [...entries].sort(compareEntries)
  const ranked: LeaderboardEntry[] = []

  sorted.forEach((entry, index) => {
    const previous = ranked[index - 1]
    const position =
      previous && isSameScore(previous, entry) ? previous.position : index + 1
    ranked.push({ ...entry, position })
  })

  return ranked
}

type StoredPick = SpecialPickInput & { userId: string; contests: number }

/** Extra rules in force for the group and the picks of its members. */
const loadSpecialPicks = async (groupId: string, season: number) => {
  const flags = await getSpecialRuleSettings(groupId, season)
  if (!flags.bonus && !flags.kamikaze)
    return { flags, picks: [] as StoredPick[] }

  const rows = await prisma.betSpecialPick.findMany({
    where: { groupId, season },
    include: { _count: { select: { contests: true } } },
  })
  return {
    flags,
    picks: rows.map((row): StoredPick => ({
      userId: row.userId,
      kind: row.kind,
      team: row.team,
      position: row.position,
      status: row.status,
      contests: row._count.contests,
    })),
  }
}

const RULE_ID_OF_KIND = {
  BONUS: SPECIAL_BONUS_RULE_ID,
  KAMIKAZE: SPECIAL_KAMIKAZE_RULE_ID,
} as const

/** Pairs each pick with its scored entry (picks of a disabled rule drop out). */
const toSpecialLines = (
  picks: StoredPick[],
  entries: RuleScore[]
): SpecialLine[] =>
  picks.flatMap((pick) => {
    const entry = entries.find((e) => e.ruleId === RULE_ID_OF_KIND[pick.kind])
    if (!entry) return []
    return [
      {
        kind: pick.kind,
        team: pick.team,
        position: pick.position,
        status: pick.status,
        score: entry.score,
        contests: pick.contests,
      },
    ]
  })

/**
 * Scores a group's bets for a season against a league table. Pass `standings`
 * to score against a fixed table (used when closing a season); otherwise the
 * table is resolved for the season. Only APPROVED members are ranked.
 *
 * Extra rules (bonus, kamikaze): every entry carries `special`. They are only
 * added to the score with `includeSpecial`, which the season close and the
 * group finalization pass so the frozen ranking includes them; the live
 * ranking leaves them out and shows them as a projection.
 */
const computeLeaderboard = async (
  groupId: string,
  season: number,
  standings?: TeamPositionAPIResponse[],
  { includeSpecial = false }: { includeSpecial?: boolean } = {}
): Promise<LeaderboardEntry[]> => {
  try {
    const [groupBets, approvedMembers] = await Promise.all([
      getUserBetsByGroupId(groupId, season),
      prisma.userBetGroup.findMany({
        where: { groupId, requestStatus: { status: 'APPROVED' } },
        select: { userId: true },
      }),
    ])

    const approvedIds = new Set(approvedMembers.map((member) => member.userId))
    const userBets = groupBets.filter((bet) => approvedIds.has(bet.userId))

    if (userBets.length === 0) {
      return []
    }

    const [brazilianLeague, rules, special, userInfos] = await Promise.all([
      standings ?? getStandings(season),
      getGroupSeasonRules(groupId, season),
      loadSpecialPicks(groupId, season),
      prisma.user.findMany({
        where: { id: { in: userBets.map((userBet) => userBet.userId) } },
      }),
    ])

    const entries: ScoredEntry[] = []
    for (const userBet of userBets) {
      const userInfo = userInfos.find((info) => info.id === userBet.userId)
      if (!userInfo) continue

      const predictions = predictionSchema.parse(userBet.predictions)
      const standardScore = calculateScore(
        predictions,
        rules,
        brazilianLeague
      ) as RuleScore[]

      const userPicks = special.picks.filter(
        (pick) => pick.userId === userBet.userId
      )
      const extra = calculateSpecialScore(
        userPicks,
        special.flags,
        rules,
        brazilianLeague
      )
      const score = includeSpecial
        ? [...standardScore, ...extra]
        : standardScore

      entries.push({
        userId: userInfo.id,
        username: userInfo.name,
        groupId,
        predictions,
        totalScore: score.reduce((total, item) => total + item.score, 0),
        score,
        special: {
          final: includeSpecial,
          lines: toSpecialLines(userPicks, extra),
        },
      })
    }

    return rankLeaderboard(entries)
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
  if (!frozen) return computeLeaderboard(groupId, season)

  // Frozen rows already hold the extra points in `score`; the picks are
  // attached so the lines can show what each member chose.
  const { picks } = await loadSpecialPicks(groupId, season)
  return frozen.map((row) => ({
    ...row,
    special: {
      final: true,
      lines: toSpecialLines(
        picks.filter((pick) => pick.userId === row.userId),
        row.score
      ),
    },
  }))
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
