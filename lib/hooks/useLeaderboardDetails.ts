import { type LeaderboardEntry } from '@/types'
import { getDetailsStatus } from '@/utils/leaderboard-details.utils'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo } from 'react'

interface UseLeaderboardDetailsParams {
  userId: string | null
  groupId: string | null
  leaderboard: LeaderboardEntry[]
  /** The ranking of the requested group and season is loaded. */
  ready: boolean
  /** The group is not viewable in the requested season. */
  unavailable: boolean
}

/**
 * Finds a participant in the ranking once the right group/season is loaded
 * (a reload starts with an empty ranking). Goes back to the leaderboard
 * when the entry does not exist or cannot be viewed.
 */
export const useLeaderboardDetails = ({
  userId,
  groupId,
  leaderboard,
  ready,
  unavailable,
}: UseLeaderboardDetailsParams) => {
  const router = useRouter()

  const scoreDetails = useMemo(
    () =>
      ready
        ? leaderboard.find(
            (entry) => entry.userId === userId && entry.groupId === groupId
          )
        : undefined,
    [ready, leaderboard, userId, groupId]
  )

  const status = getDetailsStatus({
    userId,
    groupId,
    ready,
    unavailable,
    found: !!scoreDetails,
  })

  useEffect(() => {
    if (status === 'not-found') router.replace('/leaderboard')
  }, [status, router])

  return {
    scoreDetails,
    loading: status === 'loading',
    error: status === 'not-found' ? 'Score details not found' : null,
  }
}
