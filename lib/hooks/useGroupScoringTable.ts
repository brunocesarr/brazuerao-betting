import { getGroupScoringTable } from '@/services/brazuerao.service'
import { type GroupScoringTableAPIResponse } from '@/types/api'
import { useCallback, useEffect, useState } from 'react'

interface GroupScoringTableState {
  data: GroupScoringTableAPIResponse | null
  loading: boolean
  error: boolean
  retry: () => void
}

interface Result {
  /** Request the answer belongs to: group, season and attempt. */
  key: string
  data: GroupScoringTableAPIResponse | null
  error: boolean
}

/**
 * Table the group's ranking is scored against. Pass a null groupId to skip
 * the request (e.g. while the section is collapsed). Loading is derived
 * from "no answer for this request yet", so a group/season switch never
 * shows the previous table.
 */
export function useGroupScoringTable(
  groupId: string | null,
  season: number
): GroupScoringTableState {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const key = groupId ? `${groupId}:${season}:${attempt}` : null

  useEffect(() => {
    if (!groupId || !key) return

    // Ignores the answer of a request the user already left.
    let cancelled = false
    getGroupScoringTable(groupId, season)
      .then((data) => {
        if (!cancelled) setResult({ key, data, error: false })
      })
      .catch((reason) => {
        console.error('Failed to load the group table:', reason)
        if (!cancelled) setResult({ key, data: null, error: true })
      })

    return () => {
      cancelled = true
    }
  }, [groupId, season, key])

  const retry = useCallback(() => setAttempt((value) => value + 1), [])
  const current = key !== null && result?.key === key ? result : null

  return {
    data: current?.data ?? null,
    loading: key !== null && current === null,
    error: current?.error ?? false,
    retry,
  }
}
