'use client'

import SpecialLines from '@/components/leaderboard/SpecialLines'
import { PageHeader } from '@/components/leaderboard/details/PageHeader'
import { PredictionComparisonTable } from '@/components/leaderboard/details/PredictionComparisonTable'
import { PredictionsTable } from '@/components/leaderboard/details/PredictionsTable'
import { ScoreBreakdown } from '@/components/leaderboard/details/ScoreBreakdown'
import { TotalScoreCard } from '@/components/leaderboard/details/TotalScoreCard'
import { Button } from '@/components/shared/Button'
import { LoadingState } from '@/components/shared/LoadingState'
import { RuleTypeEnum } from '@/constants/constants'
import { useLeaderboard } from '@/lib/contexts/LeaderboardContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { useBetDeadline } from '@/lib/hooks/useBetDeadline'
import { useFinalStandings } from '@/lib/hooks/useFinalStandings'
import { useLeaderboardDetails } from '@/lib/hooks/useLeaderboardDetails'
import { parseSeasonParam } from '@/utils/leaderboard-details.utils'
import { calculateScoredRules } from '@/utils/leaderboard.utils'
import { buildComparison } from '@/utils/prediction-comparison.utils'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'

const RULE_LABELS: Record<string, string> = {
  [RuleTypeEnum.champion]: 'Campeão',
  [RuleTypeEnum.position]: 'Posição exata',
  [RuleTypeEnum.zone]: 'Zona',
}

/**
 * useSearchParams() must sit under a <Suspense> boundary, otherwise the
 * static prerender of this route fails at build time
 * (missing-suspense-with-csr-bailout).
 */
export default function LeaderboardDetailsPage() {
  return (
    <Suspense fallback={<LoadingState message="Carregando detalhes..." />}>
      <LeaderboardDetailsContent />
    </Suspense>
  )
}

function LeaderboardDetailsContent() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const userId = searchParams.get('userId')
  const groupId = searchParams.get('groupId')
  const seasonParam = parseSeasonParam(searchParams.get('season'))

  const { isLoading: seasonLoading } = useSeason()
  const {
    leaderboard,
    getRuleByRuleId,
    username,
    groups,
    isPastSeason,
    selectedSeason,
    groupsSeason,
    leaderboardOf,
    focusGroup,
  } = useLeaderboard()

  // Old links have no season: they keep the season being viewed.
  const targetSeason = seasonParam ?? selectedSeason

  // Loads the link's group and season (direct link, reload, other group).
  useEffect(() => {
    if (seasonLoading || !groupId) return
    focusGroup(groupId, seasonParam ?? undefined)
    // Only when the link changes: focusGroup changes on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonLoading, groupId, seasonParam])

  const ready =
    !seasonLoading &&
    leaderboardOf?.groupId === groupId &&
    leaderboardOf?.season === targetSeason
  const unavailable =
    !seasonLoading &&
    groupsSeason === targetSeason &&
    !groups.some((group) => group.groupId === groupId)

  const { isExpired: groupExpired } = useBetDeadline(groupId, groups)
  const isExpired = groupExpired || isPastSeason
  const { scoreDetails, loading } = useLeaderboardDetails({
    userId,
    groupId,
    leaderboard,
    ready,
    unavailable,
  })
  // Only closed group-seasons come with a table (the server decides).
  const finalStandings = useFinalStandings(ready ? groupId : null, targetSeason)

  const handleEditPredictions = () => {
    router.push(`/betting?groupId=${groupId}`)
  }

  const ruleLabel = (ruleId: string) =>
    RULE_LABELS[getRuleByRuleId(ruleId)?.ruleType ?? ''] ?? 'Pontuou'

  if (loading) {
    return <LoadingState message="Carregando detalhes..." />
  }

  if (!scoreDetails) {
    return null
  }

  const scoredRulesCount = calculateScoredRules(scoreDetails.score)
  const standings = finalStandings.data
  const comparison =
    standings?.closed && standings.table.length > 0
      ? buildComparison(
          scoreDetails.predictions,
          standings.table,
          scoreDetails.score,
          (ruleId) => getRuleByRuleId(ruleId)?.ruleType
        )
      : null

  return (
    <div className="min-h-screen bg-[#1a1a1a]">
      <div className="container mx-auto max-w-5xl px-3 py-6 sm:px-4 sm:py-8">
        <PageHeader />

        <TotalScoreCard
          totalScore={scoreDetails.totalScore}
          scoredRulesCount={scoredRulesCount}
        />

        <ScoreBreakdown
          scoreDetails={scoreDetails}
          getRuleByRuleId={getRuleByRuleId}
        />

        {scoreDetails.special && (
          <SpecialLines
            userId={scoreDetails.userId}
            groupId={scoreDetails.groupId}
            season={targetSeason}
            final={scoreDetails.special.final}
            lines={scoreDetails.special.lines}
          />
        )}

        {finalStandings.loading ? (
          <LoadingState message="Carregando classificação final..." />
        ) : comparison && standings ? (
          <PredictionComparisonTable
            rows={comparison.rows}
            summary={comparison.summary}
            year={standings.year}
            username={scoreDetails.username}
            partial={standings.partial}
            ruleLabel={ruleLabel}
          />
        ) : (
          <PredictionsTable predictions={scoreDetails.predictions} />
        )}

        {username && scoreDetails.username == username && (
          <Button
            className="flex-1 mt-8 flex gap-4 w-full h-14"
            type="button"
            variant="primary"
            onClick={handleEditPredictions}
            disabled={isExpired}
          >
            Editar Previsões
          </Button>
        )}
      </div>
    </div>
  )
}
