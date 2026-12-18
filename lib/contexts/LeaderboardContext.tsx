'use client'

import { useSeason } from '@/lib/contexts/SeasonContext'
import {
  getAllBetRules,
  getIndividualUserScore,
  getLeaderboardGroupRules,
  getLeaderboardGroups,
  getScoreForLeaderboardGroup,
  getSeasons,
} from '@/services/brazuerao.service'
import {
  type SeasonRuleAPIResponse,
  type SeasonSummaryAPIResponse,
} from '@/types/api'
import {
  type LeaderboardEntry,
  type RuleBet,
  type ScoreEntry,
  type UserBetGroup,
} from '@/types/domain'
import { mergeSeasonRule } from '@/utils/leaderboard.utils'
import { useSession } from 'next-auth/react'
import { createContext, useContext, useEffect, useRef, useState } from 'react'

interface LeaderboardOf {
  groupId: string
  season: number
}

interface LeaderboardContextType {
  rules: RuleBet[]
  /**
   * Rules the selected group was scored with in the selected season
   * (frozen snapshot). Empty while loading or if unavailable.
   */
  seasonRules: SeasonRuleAPIResponse[]
  groups: UserBetGroup[]
  myUserScore: ScoreEntry[]
  leaderboard: LeaderboardEntry[]
  selectedGroup: string
  /** Every season the site has run, newest first. */
  seasons: SeasonSummaryAPIResponse[]
  /** Season being viewed (the active one unless the user picked another). */
  selectedSeason: number
  /** True when viewing any season other than the active one: read-only. */
  isPastSeason: boolean
  /** Season the current `groups` list belongs to (null while loading). */
  groupsSeason: number | null
  /** Group and season the current `leaderboard` belongs to (null while loading). */
  leaderboardOf: LeaderboardOf | null
  username?: string | null
  loading: boolean
  /** The last load failed (network/server): the page offers a retry. */
  loadError: boolean
  /** Repeats whatever failed (groups or ranking). */
  retry: () => void
  onChangeSelectedGroup: (groupId: string) => void
  onChangeSelectedSeason: (year: number) => void
  /** Shows one group of one season (deep links, e.g. the details page). */
  focusGroup: (groupId: string, season?: number) => void
  /** The rule as scored in the selected season (points of that year). */
  getRuleByRuleId: (ruleId: string) => RuleBet | undefined
  fetchLeaderboard: () => Promise<void>
}

const LeaderboardContext = createContext<LeaderboardContextType | undefined>(
  undefined
)

export function LeaderboardProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { data: session, status } = useSession()
  const { year: activeYear, isLoading: seasonLoading } = useSeason()
  const [myUserScore, setMyUserScore] = useState<ScoreEntry[]>([])
  const [rules, setRules] = useState<RuleBet[]>([])
  const [loadedSeasonRules, setLoadedSeasonRules] = useState<
    SeasonRuleAPIResponse[]
  >([])
  const [groups, setGroups] = useState<UserBetGroup[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
  const [selectedGroup, setSelectedGroup] = useState<string>('')
  const [seasons, setSeasons] = useState<SeasonSummaryAPIResponse[]>([])
  const [pickedSeason, setPickedSeason] = useState<number | null>(null)
  const [groupsSeason, setGroupsSeason] = useState<number | null>(null)
  const [leaderboardOf, setLeaderboardOf] = useState<LeaderboardOf | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)

  const selectedSeason = pickedSeason ?? activeYear
  const isPastSeason = selectedSeason !== activeYear

  // Season rules are loaded with the ranking; never show another group's.
  const seasonRules =
    leaderboardOf?.groupId === selectedGroup &&
    leaderboardOf?.season === selectedSeason
      ? loadedSeasonRules
      : []

  // Ignores responses from a season/group the user already navigated away from.
  const requestId = useRef(0)
  // Group to select once the season's groups arrive (season switch or deep link).
  const preferredGroup = useRef<string | null>(null)

  useEffect(() => {
    getSeasons()
      .then((list) => setSeasons(Array.isArray(list) ? list : []))
      .catch((error) => console.error('Failed to fetch seasons:', error))
  }, [])

  useEffect(() => {
    loadInitialData()
  }, [status, seasonLoading, selectedSeason])

  useEffect(() => {
    if (selectedGroup) {
      fetchLeaderboard()
    }
  }, [selectedGroup, selectedSeason])

  const loadInitialData = async () => {
    if (status === 'loading' || seasonLoading) return

    const currentRequest = ++requestId.current
    const season = selectedSeason
    try {
      setLoading(true)

      const [userGroups, rulesData] = await Promise.all([
        getLeaderboardGroups(season),
        getAllBetRules(),
      ])
      if (currentRequest !== requestId.current) return

      setLoadError(false)
      setGroups(userGroups)
      setRules(rulesData)
      setGroupsSeason(season)
      const keep = userGroups?.find(
        (group) => group.groupId === preferredGroup.current
      )
      preferredGroup.current = null
      setSelectedGroup(keep?.groupId ?? userGroups?.[0]?.groupId ?? '')
      if (!userGroups || userGroups.length === 0) {
        setLeaderboard([])
        setMyUserScore([])
      }
    } catch (error) {
      console.error('Failed to fetch initial data:', error)
      if (currentRequest === requestId.current) {
        setGroups([])
        setGroupsSeason(season)
        setLoadError(true)
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }

  const fetchLeaderboard = async () => {
    if (status === 'loading') return

    const currentRequest = ++requestId.current
    const groupId = selectedGroup
    const season = selectedSeason
    try {
      setLoading(true)

      // Independent requests: one failing must not keep the others from
      // loading.
      const [scoreResult, leaderboardResult, rulesResult] =
        await Promise.allSettled([
          status === 'authenticated'
            ? getIndividualUserScore(season)
            : Promise.resolve([]),
          getScoreForLeaderboardGroup(groupId, season),
          getLeaderboardGroupRules(groupId, season),
        ])
      if (currentRequest !== requestId.current) return

      if (scoreResult.status === 'rejected') {
        console.error('Failed to fetch user score:', scoreResult.reason)
      }
      if (leaderboardResult.status === 'rejected') {
        console.error('Failed to fetch leaderboard:', leaderboardResult.reason)
      }
      setLoadError(leaderboardResult.status === 'rejected')
      if (rulesResult.status === 'rejected') {
        console.error('Failed to fetch season rules:', rulesResult.reason)
      }

      const myScore: ScoreEntry[] =
        scoreResult.status === 'fulfilled'
          ? (scoreResult.value?.find((score) => score.groupId === groupId)
              ?.score ?? [])
          : []
      setMyUserScore(myScore)
      setLeaderboard(
        leaderboardResult.status === 'fulfilled' ? leaderboardResult.value : []
      )
      setLoadedSeasonRules(
        rulesResult.status === 'fulfilled' ? rulesResult.value : []
      )
      setLeaderboardOf({ groupId, season })
    } catch (error) {
      console.error('Failed to fetch leaderboard:', error)
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }

  const retry = () => {
    setLoadError(false)
    // No groups means the first load failed; otherwise only the ranking did.
    if (groups.length === 0 || !selectedGroup) void loadInitialData()
    else void fetchLeaderboard()
  }

  /** Clears everything (groups differ per season) and loads `year`. */
  const switchSeason = (year: number, keepGroup: string | null) => {
    preferredGroup.current = keepGroup
    // Clear first: stale rows must not flash under another season.
    setGroups([])
    setSelectedGroup('')
    setLeaderboard([])
    setMyUserScore([])
    setLoadedSeasonRules([])
    setGroupsSeason(null)
    setLeaderboardOf(null)
    setPickedSeason(year === activeYear ? null : year)
  }

  const onChangeSelectedSeason = (year: number) => {
    if (year === selectedSeason) return
    // Clicking a year in a group's history must stay on that group.
    switchSeason(year, selectedGroup || null)
  }

  const focusGroup = (groupId: string, season?: number) => {
    const year = season ?? selectedSeason
    if (year !== selectedSeason) {
      switchSeason(year, groupId)
      return
    }
    if (groups.some((group) => group.groupId === groupId)) {
      if (groupId !== selectedGroup) setSelectedGroup(groupId)
    } else {
      // Groups not loaded yet: picked as soon as they arrive.
      preferredGroup.current = groupId
    }
  }

  const getRuleByRuleId = (ruleId: string): RuleBet | undefined =>
    mergeSeasonRule(
      rules.find((rule: RuleBet) => rule.id === ruleId),
      seasonRules.find((rule) => rule.id === ruleId)
    )

  return (
    <LeaderboardContext.Provider
      value={{
        myUserScore,
        rules,
        seasonRules,
        groups,
        leaderboard,
        selectedGroup,
        seasons,
        selectedSeason,
        isPastSeason,
        groupsSeason,
        leaderboardOf,
        loading,
        loadError,
        retry,
        getRuleByRuleId,
        username: session?.user.name,
        onChangeSelectedGroup: setSelectedGroup,
        onChangeSelectedSeason,
        focusGroup,
        fetchLeaderboard,
      }}
    >
      {children}
    </LeaderboardContext.Provider>
  )
}

export function useLeaderboard() {
  const context = useContext(LeaderboardContext)
  if (!context) {
    throw new Error('useLeaderboard must be used')
  }
  return context
}

/** Season being viewed, or null outside the leaderboard (never throws). */
export function useLeaderboardSeason(): number | null {
  return useContext(LeaderboardContext)?.selectedSeason ?? null
}

/** Reloads the ranking being shown (no-op outside the provider). */
export function useRefreshLeaderboard(): () => void {
  const context = useContext(LeaderboardContext)
  return () => {
    void context?.fetchLeaderboard()
  }
}
