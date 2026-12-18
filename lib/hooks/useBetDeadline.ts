import { type UserBetGroup } from '@/types/domain'
import { useEffect, useMemo, useState } from 'react'

/** setTimeout overflows above 2^31 - 1 ms (~24.8 days). */
const MAX_TIMEOUT_MS = 2_147_483_647

export interface BetDeadlineState {
  isExpired: boolean
  deadline: Date | null
}

/** Pure part of the hook (tested on its own). */
export function getBetDeadlineState(
  selectedGroupId: string | null,
  userGroups: UserBetGroup[],
  now: number
): BetDeadlineState {
  if (!selectedGroupId) {
    return { isExpired: false, deadline: null }
  }

  const group = userGroups.find((g) => g.groupId === selectedGroupId)
  if (!group) {
    return { isExpired: true, deadline: null }
  }

  // The API sends dates as ISO strings; new Date accepts both.
  const deadline = new Date(group.deadlineAt)
  return { isExpired: deadline.getTime() <= now, deadline }
}

/**
 * Deadline of the selected group. Re-renders by itself the moment the
 * deadline passes (and when the tab becomes visible again, since background
 * tabs throttle timers), so the page locks without a reload.
 */
export function useBetDeadline(
  selectedGroupId: string | null,
  userGroups: UserBetGroup[]
): BetDeadlineState {
  const [now, setNow] = useState(() => Date.now())

  const state = useMemo(
    () => getBetDeadlineState(selectedGroupId, userGroups, now),
    [selectedGroupId, userGroups, now]
  )

  const deadlineMs = state.deadline?.getTime() ?? null

  useEffect(() => {
    if (deadlineMs === null || state.isExpired) return

    // +50 ms so the tick lands after the deadline, never just before it.
    // Long waits are capped; the effect reschedules after each tick.
    const delay = Math.min(
      Math.max(deadlineMs - Date.now(), 0) + 50,
      MAX_TIMEOUT_MS
    )
    const timer = setTimeout(() => setNow(Date.now()), delay)
    return () => clearTimeout(timer)
  }, [deadlineMs, state.isExpired, now])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setNow(Date.now())
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  return state
}
