'use client'

import { BetGroupSelectSimple } from '@/components/betting/BetGroupSelect'
import { EmptyState } from '@/components/leaderboard/EmptyState'
import ExportGroupPDFDropdown from '@/components/leaderboard/ExportGroupPDFButton'
import { GroupHistory } from '@/components/leaderboard/GroupHistory'
import { InfoCard } from '@/components/leaderboard/InfoCard'
import { LeaderboardTable } from '@/components/leaderboard/LeaderboardTable'
import { PageHeader } from '@/components/leaderboard/PageHeader'
import { PastSeasonBanner } from '@/components/leaderboard/PastSeasonBanner'
import { SeasonSelector } from '@/components/leaderboard/SeasonSelector'
import { SummaryCards } from '@/components/leaderboard/SummaryCards'
import { Button } from '@/components/shared/Button'
import { LoadingState } from '@/components/shared/LoadingState'
import { LocalStorageKeysCache } from '@/constants/local-storage.constants'
import { useLeaderboard } from '@/lib/contexts/LeaderboardContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { useBetDeadline } from '@/lib/hooks/useBetDeadline'
import localStorageService from '@/services/local-storage.service'
import { RefreshCcw } from 'lucide-react'
import { useState } from 'react'

export default function LeaderboardPage() {
  const {
    myUserScore,
    username,
    groups,
    rules,
    seasonRules,
    leaderboard,
    selectedGroup,
    seasons,
    selectedSeason,
    isPastSeason,
    loading,
    onChangeSelectedGroup,
    onChangeSelectedSeason,
    getRuleByRuleId,
    fetchLeaderboard,
  } = useLeaderboard()

  const { year: activeYear } = useSeason()
  const { deadline, isExpired: groupExpired } = useBetDeadline(
    selectedGroup,
    groups
  )
  // Past seasons are history: always read-only, whatever the group deadline says.
  const isExpired = groupExpired || isPastSeason
  const pastSeasonDeadline = seasons.find(
    (s) => s.year === selectedSeason
  )?.betsCloseAt
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())

  const toggleRow = (userId: string) => {
    const newExpanded = new Set(expandedRows)
    if (newExpanded.has(userId)) {
      newExpanded.delete(userId)
    } else {
      newExpanded.add(userId)
    }
    setExpandedRows(newExpanded)
  }

  const getRules = () => {
    // Rules the group was scored with in the season being viewed.
    if (seasonRules.length > 0) {
      return [...seasonRules].sort((a, b) => a.priority - b.priority)
    }
    // Fallback (loading or unavailable): current rules, as before.
    if (!username) return rules.filter((rule) => rule.isDefault)
    const groupRules =
      leaderboard
        .find((details) => details.groupId === selectedGroup)
        ?.score.map((ruleScore) => ruleScore.ruleId) ?? []
    return rules.filter((rule) =>
      groupRules.some((groupRule) => groupRule === rule.id)
    )
  }

  const forceRefreshTable = async () => {
    localStorageService.deleteItem(
      `${LocalStorageKeysCache.GET_STANDINGS}_${selectedSeason}`
    )
    await fetchLeaderboard()
  }

  if (loading && groups.length === 0 && seasons.length === 0) {
    return <LoadingState message="Carregando scores..." />
  }

  return (
    <div className="min-h-screen bg-[#1a1a1a]">
      <div className="container mx-auto max-w-7xl px-4 py-8">
        {seasons.length > 1 && (
          <div className="mb-6 space-y-4">
            <SeasonSelector
              seasons={seasons}
              value={selectedSeason}
              onChange={onChangeSelectedSeason}
            />
            {isPastSeason && (
              <PastSeasonBanner
                year={selectedSeason}
                activeYear={activeYear}
                onBackToActive={() => onChangeSelectedSeason(activeYear)}
              />
            )}
          </div>
        )}

        {loading && groups.length === 0 && (
          <LoadingState message="Carregando scores..." />
        )}

        {username && myUserScore.length > 0 && (
          <>
            <PageHeader
              title="Minha Pontuação"
              description="Acompanhe seu desempenho e veja como está se saindo no grupo"
            />

            <SummaryCards stats={myUserScore} rules={rules} />

            <hr className="my-8 h-px border-0 bg-primary-700/50" />
          </>
        )}

        {groups && groups.length > 0 ? (
          <div className="space-y-4">
            {groups.length > 1 && (
              <BetGroupSelectSimple
                groups={groups}
                onValueChange={onChangeSelectedGroup}
                value={selectedGroup}
              />
            )}

            {loading ? (
              <LoadingState
                message="Carregando classificação..."
                className="min-h-[400px]"
              />
            ) : (
              <>
                <div className="flex flex-col md:flex-row items-end md:items-start justify-between space-y-2">
                  <PageHeader
                    title={`Grupo: ${groups.find((group) => group.groupId === selectedGroup)?.name}`}
                    description="Acompanhe seu desempenho e dos demais integrantes"
                  />

                  <div className="flex flex-col items-end justify-end space-y-2">
                    {!isPastSeason && (
                      <Button
                        type="button"
                        variant="outline"
                        className="bg-green-600"
                        onClick={forceRefreshTable}
                      >
                        <RefreshCcw className="w-4 h-4 mx-2" />
                      </Button>
                    )}
                  </div>
                </div>

                {leaderboard.length === 0 ? (
                  <EmptyState pastSeason={isPastSeason} />
                ) : (
                  <LeaderboardTable
                    leaderboard={leaderboard}
                    expandedRows={expandedRows}
                    selectedGroup={selectedGroup}
                    currentUsername={username}
                    isExpired={isExpired}
                    onToggleRow={toggleRow}
                    getRuleByRuleId={getRuleByRuleId}
                  />
                )}

                {username && leaderboard.length > 0 && (
                  <div className="flex flex-col items-end justify-end space-y-2">
                    <ExportGroupPDFDropdown
                      groupName={
                        groups.find((group) => group.groupId === selectedGroup)
                          ?.name ?? ''
                      }
                      deadline={
                        isPastSeason && pastSeasonDeadline
                          ? new Date(pastSeasonDeadline)
                          : deadline
                            ? new Date(deadline)
                            : new Date()
                      }
                      leaderboard={leaderboard}
                      getRuleByRuleId={getRuleByRuleId}
                      disabled={!isExpired}
                    />
                    {!isExpired && (
                      <p className="text-xs text-gray-400/80">
                        Funcão estará disponível após encerramento das apostas
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {selectedGroup && (
              <GroupHistory
                groupId={selectedGroup}
                selectedSeason={selectedSeason}
                onSelectSeason={onChangeSelectedSeason}
              />
            )}

            <InfoCard
              rules={getRules()}
              year={isPastSeason ? selectedSeason : undefined}
            />
          </div>
        ) : (
          !loading && <EmptyState pastSeason={isPastSeason} />
        )}
      </div>
    </div>
  )
}
