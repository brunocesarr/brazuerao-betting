'use client'

import { useSeason } from '@/lib/contexts/SeasonContext'
import {
  getAllBetRules,
  getIndividualUserScore,
  getLeaderboardGroups,
  getScoreForLeaderboardGroup,
  getSeasons,
} from '@/services/brazuerao.service'
import { SeasonSummaryAPIResponse } from '@/types/api'
import {
  LeaderboardEntry,
  RuleBet,
  ScoreEntry,
  UserBetGroup,
} from '@/types/domain'
import { useSession } from 'next-auth/react'
import { createContext, useContext, useEffect, useRef, useState } from 'react'

interface LeaderboardContextType {
  rules: RuleBet[]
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
  username?: string | null
  loading: boolean
  onChangeSelectedGroup: (groupId: string) => void
  onChangeSelectedSeason: (year: number) => void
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
  const [groups, setGroups] = useState<UserBetGroup[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
  const [selectedGroup, setSelectedGroup] = useState<string>('')
  const [seasons, setSeasons] = useState<SeasonSummaryAPIResponse[]>([])
  const [pickedSeason, setPickedSeason] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)

  const selectedSeason = pickedSeason ?? activeYear
  const isPastSeason = selectedSeason !== activeYear

  // Ignores responses from a season/group the user already navigated away from.
  const requestId = useRef(0)
  // Group to keep selected across a season switch, when it took part in both.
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
    try {
      setLoading(true)

      const [userGroups, rulesData] = await Promise.all([
        getLeaderboardGroups(selectedSeason),
        getAllBetRules(),
      ])
      if (currentRequest !== requestId.current) return

      setGroups(userGroups)
      setRules(rulesData)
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
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }

  const fetchLeaderboard = async () => {
    if (status === 'loading') return

    const currentRequest = ++requestId.current
    try {
      setLoading(true)

      // Independent requests: a failing personal score must not keep the
      // group ranking from loading, and vice versa.
      const [scoreResult, leaderboardResult] = await Promise.allSettled([
        status === 'authenticated'
          ? getIndividualUserScore(selectedSeason)
          : Promise.resolve([]),
        getScoreForLeaderboardGroup(selectedGroup, selectedSeason),
      ])
      if (currentRequest !== requestId.current) return

      if (scoreResult.status === 'rejected') {
        console.error('Failed to fetch user score:', scoreResult.reason)
      }
      if (leaderboardResult.status === 'rejected') {
        console.error('Failed to fetch leaderboard:', leaderboardResult.reason)
      }

      const myScore: ScoreEntry[] =
        scoreResult.status === 'fulfilled'
          ? (scoreResult.value?.find((score) => score.groupId === selectedGroup)
              ?.score ?? [])
          : []
      setMyUserScore(myScore)
      setLeaderboard(
        leaderboardResult.status === 'fulfilled' ? leaderboardResult.value : []
      )
    } catch (error) {
      console.error('Failed to fetch leaderboard:', error)
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }

  const onChangeSelectedSeason = (year: number) => {
    if (year === selectedSeason) return
    // Clicking a year in a group's history must stay on that group.
    preferredGroup.current = selectedGroup || null
    // Clear first: groups differ per season, and stale rows must not flash.
    setGroups([])
    setSelectedGroup('')
    setLeaderboard([])
    setMyUserScore([])
    setPickedSeason(year === activeYear ? null : year)
  }

  const getRuleByRuleId = (ruleId: string): RuleBet | undefined => {
    return rules.find((rule: RuleBet) => rule.id === ruleId)
  }

  return (
    <LeaderboardContext.Provider
      value={{
        myUserScore,
        rules,
        groups,
        leaderboard,
        selectedGroup,
        seasons,
        selectedSeason,
        isPastSeason,
        loading,
        getRuleByRuleId,
        username: session?.user.name,
        onChangeSelectedGroup: setSelectedGroup,
        onChangeSelectedSeason,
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
