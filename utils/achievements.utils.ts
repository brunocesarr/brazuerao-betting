import { type MedalId, MEDAL_IDS } from '@/constants/achievements.constants'
import {
  SPECIAL_BONUS_RULE_ID,
  SPECIAL_KAMIKAZE_RULE_ID,
} from '@/services/scoring.service'
import { type TeamPositionAPIResponse } from '@/types/api'
import { normalizeTeamName } from '@/utils/team-name.utils'

/**
 * Medals and the all-time "Hall of Fame" of a group, computed from the
 * frozen results of its closed seasons. Pure: the caller loads the data.
 */

/** Relegated teams in Série A (the last 4). */
const RELEGATION_SPOTS = 4

export interface SeasonResultRecord {
  userId: string
  username: string
  /** Shared on ties (1, 1, 3). */
  position: number
  totalScore: number
  score: { ruleId: string; score: number; teams: string[] }[]
  predictions: string[]
}

export interface SeasonRecord {
  year: number
  results: SeasonResultRecord[]
  /** Final table the season was scored against ([] when unknown). */
  table: TeamPositionAPIResponse[]
  /** Champion rules of that season: the fallback when there is no table. */
  championRuleIds: string[]
}

export interface Award {
  medal: MedalId
  year: number
  userId: string
  username: string
  /** Short context, e.g. the team. Null when the medal says it all. */
  detail: string | null
}

export interface HallOfFameEntry {
  userId: string
  /** The name of the member's most recent season. */
  username: string
  seasons: number
  titles: number
  /** Top-3 finishes (titles included). */
  podiums: number
  lanterns: number
  bestPosition: number
  averagePosition: number
  medals: Partial<Record<MedalId, number>>
}

export interface GroupAchievements {
  /** Closed seasons, newest first. */
  years: number[]
  /** Newest season first, then medal order, then name. */
  awards: Award[]
  hallOfFame: HallOfFameEntry[]
}

const key = normalizeTeamName

const positionOf = (table: TeamPositionAPIResponse[], team: string) =>
  table.find((entry) => key(entry.name) === key(team))?.position

/** Positions where the bet matches the table exactly. */
const exactHits = (predictions: string[], table: TeamPositionAPIResponse[]) => {
  const byPosition = new Map(
    table.map((team) => [team.position, key(team.name)])
  )
  return predictions.filter(
    (team, index) => byPosition.get(index + 1) === key(team)
  ).length
}

const hitOf = (result: SeasonResultRecord, ruleId: string) => {
  const entry = result.score.find((item) => item.ruleId === ruleId)
  return entry && entry.score > 0 ? entry : null
}

function seasonAwards(season: SeasonRecord): Award[] {
  const { year, results, table } = season
  const awards: Award[] = []
  const award = (
    medal: MedalId,
    result: SeasonResultRecord,
    detail: string | null = null
  ) =>
    awards.push({
      medal,
      year,
      userId: result.userId,
      username: result.username,
      detail,
    })

  const lastPosition = Math.max(0, ...results.map((r) => r.position))
  const champion = table.find((team) => team.position === 1)
  const sorted = [...table].sort((a, b) => a.position - b.position)
  const relegated =
    table.length >= 2 * RELEGATION_SPOTS
      ? new Set(sorted.slice(-RELEGATION_SPOTS).map((team) => key(team.name)))
      : null
  const hits = new Map(
    results.map((r) => [r.userId, exactHits(r.predictions, table)])
  )
  const mostHits = Math.max(0, ...hits.values())

  const withTeamPosition = (team: string | undefined) => {
    if (!team) return null
    const position = positionOf(table, team)
    return position ? `${team} em ${position}º` : team
  }

  results.forEach((result) => {
    if (result.position === 1) award('champion', result)

    if (champion) {
      if (key(result.predictions[0] ?? '') === key(champion.name)) {
        award('nostradamus', result, champion.name)
      }
    } else {
      const hit = season.championRuleIds
        .map((id) => hitOf(result, id))
        .find(Boolean)
      if (hit) award('nostradamus', result, hit.teams[0] ?? null)
    }

    const kamikaze = hitOf(result, SPECIAL_KAMIKAZE_RULE_ID)
    if (kamikaze) {
      award('kamikaze', result, withTeamPosition(kamikaze.teams[0]))
    }
    const bonus = hitOf(result, SPECIAL_BONUS_RULE_ID)
    if (bonus) award('bonus', result, withTeamPosition(bonus.teams[0]))

    // "More than everybody": meaningless alone in the group.
    if (
      results.length >= 2 &&
      mostHits > 0 &&
      hits.get(result.userId) === mostHits
    ) {
      award(
        'sniper',
        result,
        `${mostHits} ${mostHits === 1 ? 'posição exata' : 'posições exatas'}`
      )
    }

    if (relegated) {
      const bottom = result.predictions.slice(-RELEGATION_SPOTS).map(key)
      if (
        bottom.length === RELEGATION_SPOTS &&
        bottom.every((team) => relegated.has(team))
      ) {
        award('gravedigger', result)
      }
    }

    // Position 1 is never last (one player, or everybody tied).
    if (lastPosition > 1 && result.position === lastPosition) {
      award('lantern', result)
    }
  })

  return awards
}

const medalOrder = (medal: MedalId) => MEDAL_IDS.indexOf(medal)

export function buildGroupAchievements(
  seasons: SeasonRecord[]
): GroupAchievements {
  const closed = [...seasons]
    .filter((season) => season.results.length > 0)
    .sort((a, b) => b.year - a.year)

  const awards = closed
    .flatMap(seasonAwards)
    .sort(
      (a, b) =>
        b.year - a.year ||
        medalOrder(a.medal) - medalOrder(b.medal) ||
        a.username.localeCompare(b.username)
    )

  const hall = new Map<string, HallOfFameEntry & { positionSum: number }>()
  closed.forEach((season) => {
    season.results.forEach((result) => {
      const entry = hall.get(result.userId) ?? {
        userId: result.userId,
        // Newest season first: the latest name wins.
        username: result.username,
        seasons: 0,
        titles: 0,
        podiums: 0,
        lanterns: 0,
        bestPosition: result.position,
        averagePosition: 0,
        positionSum: 0,
        medals: {},
      }
      entry.seasons++
      entry.positionSum += result.position
      entry.bestPosition = Math.min(entry.bestPosition, result.position)
      if (result.position === 1) entry.titles++
      if (result.position <= 3) entry.podiums++
      hall.set(result.userId, entry)
    })
  })
  awards.forEach((award) => {
    const entry = hall.get(award.userId)
    if (!entry) return
    entry.medals[award.medal] = (entry.medals[award.medal] ?? 0) + 1
    if (award.medal === 'lantern') entry.lanterns++
  })

  const hallOfFame = Array.from(hall.values())
    .map(({ positionSum, ...entry }) => ({
      ...entry,
      averagePosition: positionSum / entry.seasons,
    }))
    .sort(
      (a, b) =>
        b.titles - a.titles ||
        b.podiums - a.podiums ||
        a.averagePosition - b.averagePosition ||
        b.seasons - a.seasons ||
        a.username.localeCompare(b.username)
    )

  return {
    years: closed.map((season) => season.year),
    awards,
    hallOfFame,
  }
}
