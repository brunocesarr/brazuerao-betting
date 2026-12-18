import { getGroupFinalStandings } from '@/services/brazuerao.service'
import { type FinalStandingsAPIResponse } from '@/types/api'
import { useEffect, useState } from 'react'

interface FinalStandingsState {
  data: FinalStandingsAPIResponse | null
  loading: boolean
}

/**
 * Final table of a closed group-season. data.closed is false while the
 * season is open. A failure leaves data null: the page falls back to the
 * plain bet table.
 */
export function useFinalStandings(
  groupId: string | null,
  season: number
): FinalStandingsState {
  const [state, setState] = useState<FinalStandingsState>({
    data: null,
    loading: !!groupId,
  })

  useEffect(() => {
    if (!groupId) {
      setState({ data: null, loading: false })
      return
    }

    // Ignores the answer of a group/season the user already left.
    let cancelled = false
    setState({ data: null, loading: true })

    getGroupFinalStandings(groupId, season)
      .then((data) => {
        if (!cancelled) setState({ data, loading: false })
      })
      .catch((error) => {
        console.error('Failed to load final standings:', error)
        if (!cancelled) setState({ data: null, loading: false })
      })

    return () => {
      cancelled = true
    }
  }, [groupId, season])

  return state
}
