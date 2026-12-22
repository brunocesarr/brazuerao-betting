'use client'

import { EmptyState } from '@/components/leaderboard/EmptyState'
import { GroupHistory } from '@/components/leaderboard/GroupHistory'
import { InfoCard } from '@/components/leaderboard/InfoCard'
import LeaderboardFilters from '@/components/leaderboard/LeaderboardFilters'
import LeaderboardHero, {
  type HeroStatus,
} from '@/components/leaderboard/LeaderboardHero'
import { LeaderboardTable } from '@/components/leaderboard/LeaderboardTable'
import { mergedHref } from '@/components/leaderboard/merged/merged-ui'
import MyRankBar from '@/components/leaderboard/MyRankBar'
import { PastSeasonBanner } from '@/components/leaderboard/PastSeasonBanner'
import Podium from '@/components/leaderboard/Podium'
import { SummaryCards } from '@/components/leaderboard/SummaryCards'
import { LoadingState } from '@/components/shared/LoadingState'
import OfflineBanner from '@/components/shared/OfflineBanner'
import RetryError from '@/components/shared/RetryError'
import { LocalStorageKeysCache } from '@/constants/local-storage.constants'
import { useLeaderboard } from '@/lib/contexts/LeaderboardContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { useBetDeadline } from '@/lib/hooks/useBetDeadline'
import localStorageService from '@/services/local-storage.service'
import type { RuleBet } from '@/types/domain'
import type { LeaderboardColumnRule } from '@/types/leaderboard.types'
import { ChevronRight, FileDown, Info, Lock, Users } from 'lucide-react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

/**
 * Below-the-fold / on-demand features load in their own chunks, so the
 * ranking does not ship them up front. The PDF export carries jsPDF +
 * autotable (hundreds of KB) that most phone users never use.
 */
const ExportGroupPDFDropdown = dynamic(
  () => import('@/components/leaderboard/ExportGroupPDFButton'),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden
        className="h-11 w-full animate-pulse rounded-xl bg-white/5 sm:w-44"
      />
    ),
  }
)
const HeadToHeadSection = dynamic(
  () => import('@/components/leaderboard/HeadToHeadSection'),
  { ssr: false }
)
const WhatIfSimulator = dynamic(
  () => import('@/components/leaderboard/WhatIfSimulator'),
  { ssr: false }
)
const GroupConsensusSection = dynamic(
  () => import('@/components/leaderboard/GroupConsensusSection'),
  { ssr: false }
)
const SecondHalfSection = dynamic(
  () => import('@/components/leaderboard/SecondHalfSection'),
  { ssr: false }
)
const HallOfFame = dynamic(
  () => import('@/components/leaderboard/HallOfFame'),
  { ssr: false }
)
const RecapShareButton = dynamic(
  () => import('@/components/leaderboard/RecapShareButton'),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden
        className="h-11 w-full animate-pulse rounded-xl bg-white/5 sm:w-44"
      />
    ),
  }
)

const SEARCH_MIN_PLAYERS = 7

const formatShortDateTime = (value: Date | string) =>
  new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

const byPriority = (a: { priority?: number }, b: { priority?: number }) =>
  (a.priority ?? 0) - (b.priority ?? 0)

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
    loadError,
    retry,
    onChangeSelectedGroup,
    onChangeSelectedSeason,
    getRuleByRuleId,
    fetchLeaderboard,
    focusGroup,
  } = useLeaderboard()

  // Deep link (e.g. a push notification): /leaderboard?groupId=... opens
  // that group once. Read from the URL directly, so the page needs no
  // Suspense boundary for useSearchParams; the query is then dropped.
  useEffect(() => {
    const url = new URL(window.location.href)
    const linkedGroup = url.searchParams.get('groupId')
    if (!linkedGroup) return
    focusGroup(linkedGroup)
    url.searchParams.delete('groupId')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
    // Mount only: focusGroup changes on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { year: activeYear } = useSeason()
  const { deadline, isExpired: groupExpired } = useBetDeadline(
    selectedGroup,
    groups
  )
  // Past seasons are history: always read-only, whatever the group deadline says.
  const isExpired = groupExpired || isPastSeason
  const seasonInfo = seasons.find((s) => s.year === selectedSeason)
  const pastSeasonDeadline = seasonInfo?.betsCloseAt

  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  // A new group/season starts collapsed and unfiltered.
  useEffect(() => {
    setExpandedRows(new Set())
    setQuery('')
  }, [selectedGroup, selectedSeason])

  const toggleRow = useCallback((userId: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }, [])

  /** Rules the group was scored with in the season being viewed. */
  const getColumns = (): LeaderboardColumnRule[] => {
    if (seasonRules.length > 0) return [...seasonRules].sort(byPriority)

    // Fallback (loading or unavailable): rules present in the scores.
    const fromScores = (leaderboard[0]?.score ?? [])
      .map((score) => getRuleByRuleId(score.ruleId))
      .filter((rule): rule is RuleBet => !!rule)
    if (fromScores.length > 0) return fromScores.sort(byPriority)

    return rules.filter((rule) => rule.isDefault).sort(byPriority)
  }
  const columns = getColumns()

  const selectedGroupInfo = groups.find(
    (group) => group.groupId === selectedGroup
  )
  const myEntry = username
    ? leaderboard.find((entry) => entry.username === username)
    : undefined
  const leader = leaderboard[0]

  const normalizedQuery = query.trim().toLowerCase()
  const visibleEntries = normalizedQuery
    ? leaderboard.filter((entry) =>
        entry.username.toLowerCase().includes(normalizedQuery)
      )
    : leaderboard

  // Extra rules are a projection until the season is frozen.
  const specialLive = leaderboard.some(
    (entry) =>
      entry.special && !entry.special.final && entry.special.lines.length > 0
  )

  const heroStatus: HeroStatus = isPastSeason
    ? { tone: 'finished', label: `Temporada ${selectedSeason} · histórico` }
    : selectedGroupInfo?.seasonClosedAt
      ? { tone: 'finished', label: `Bolão ${selectedSeason} finalizado` }
      : seasonInfo?.status === 'FINISHED'
        ? { tone: 'finished', label: `Temporada ${selectedSeason} encerrada` }
        : seasonInfo?.status === 'UPCOMING'
          ? { tone: 'upcoming', label: 'Apostas ainda não abertas' }
          : isExpired
            ? { tone: 'live', label: 'Apostas encerradas · pontuação ao vivo' }
            : {
                tone: 'open',
                label: deadline
                  ? `Apostas abertas até ${formatShortDateTime(deadline)}`
                  : 'Apostas abertas',
              }

  const forceRefreshTable = async () => {
    setRefreshing(true)
    try {
      localStorageService.deleteItem(
        `${LocalStorageKeysCache.GET_STANDINGS}_${selectedSeason}`
      )
      await fetchLeaderboard()
    } finally {
      setRefreshing(false)
    }
  }

  const jumpToMe = () => {
    if (!myEntry) return
    setQuery('')
    requestAnimationFrame(() =>
      document
        .getElementById(`lb-row-${myEntry.userId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    )
  }

  if (loading && groups.length === 0 && seasons.length === 0) {
    return <LoadingState message="Carregando ranking..." />
  }

  const showContent = groups.length > 0

  return (
    <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-16 sm:pt-10">
      <div className="container mx-auto max-w-7xl space-y-6 px-3 sm:px-4">
        <LeaderboardHero
          title={selectedGroupInfo?.name ?? 'Ranking'}
          season={selectedSeason}
          status={heroStatus}
          participants={leaderboard.length}
          leader={leader}
          myEntry={myEntry}
          onJumpToMe={myEntry ? jumpToMe : undefined}
          isLoading={loading}
        />

        <OfflineBanner />

        {myEntry && !loading && (
          <MyRankBar
            entry={myEntry}
            total={leaderboard.length}
            leaderScore={leader?.totalScore ?? 0}
            onJump={jumpToMe}
          />
        )}

        <LeaderboardFilters
          seasons={seasons}
          season={selectedSeason}
          onSeasonChange={onChangeSelectedSeason}
          groups={groups}
          groupId={selectedGroup}
          onGroupChange={onChangeSelectedGroup}
          query={query}
          onQueryChange={setQuery}
          showSearch={leaderboard.length >= SEARCH_MIN_PLAYERS}
          canRefresh={!isPastSeason && !!selectedGroup}
          refreshing={refreshing || loading}
          onRefresh={forceRefreshTable}
        />

        {groups.length > 1 && selectedGroup && (
          <Link
            href={mergedHref({
              groups: [selectedGroup],
              season: selectedSeason,
            })}
            className="focus-visible:ring-primary-400 flex min-h-14 items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 transition-colors hover:border-white/20 focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className="bg-primary-500/15 text-primary-300 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
              <Users className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-white">
                Juntar grupos
              </span>
              <span className="block text-xs text-gray-400">
                Veja um ranking único com os participantes de vários grupos
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-500" />
          </Link>
        )}

        {isPastSeason && (
          <PastSeasonBanner
            year={selectedSeason}
            activeYear={activeYear}
            onBackToActive={() => onChangeSelectedSeason(activeYear)}
          />
        )}

        {specialLive && (
          <div
            role="status"
            className="flex gap-3 rounded-2xl border border-yellow-300/30 bg-yellow-300/[0.07] p-4 text-sm text-yellow-100"
          >
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-yellow-300" />
            <p>
              <strong>O total ainda não inclui as regras extras.</strong> O
              bônus do time do coração e o kamikaze aparecem como projeção em
              cada jogador e só entram na pontuação quando a temporada for
              encerrada. A classificação final pode mudar.
            </p>
          </div>
        )}

        {loadError && !loading ? (
          <RetryError
            title="Não foi possível carregar o ranking"
            onRetry={retry}
          />
        ) : !showContent ? (
          !loading && <EmptyState pastSeason={isPastSeason} />
        ) : loading ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-40 animate-pulse rounded-3xl bg-white/[0.04]" />
            <div className="h-64 animate-pulse rounded-3xl bg-white/[0.04]" />
          </div>
        ) : (
          <>
            {username && myUserScore.length > 0 && (
              <SummaryCards
                stats={myUserScore}
                rules={columns}
                entry={myEntry}
                leader={leader}
                participants={leaderboard.length}
              />
            )}

            {leaderboard.length === 0 ? (
              <EmptyState pastSeason={isPastSeason} />
            ) : (
              <>
                {!normalizedQuery && leaderboard.length >= 3 && (
                  <Podium entries={leaderboard} currentUsername={username} />
                )}

                <LeaderboardTable
                  leaderboard={visibleEntries}
                  totalPlayers={leaderboard.length}
                  leaderScore={leader?.totalScore ?? 0}
                  columns={columns}
                  expandedRows={expandedRows}
                  selectedGroup={selectedGroup}
                  currentUsername={username}
                  isExpired={isExpired}
                  onToggleRow={toggleRow}
                  getRuleByRuleId={getRuleByRuleId}
                />
              </>
            )}

            {/* Optional per group and season; renders nothing when off. */}
            {selectedGroup && (
              <SecondHalfSection
                key={`second-half-${selectedGroup}-${selectedSeason}`}
                groupId={selectedGroup}
                season={selectedSeason}
              />
            )}

            {/* Bets are secret until they lock: the comparison, the group's
                average bet and the simulator all need everybody's bet, so
                none of them is offered before. */}
            {isExpired && leaderboard.length >= 2 && (
              <HeadToHeadSection
                key={`${selectedGroup}-${selectedSeason}`}
                entries={leaderboard}
                currentUserId={myEntry?.userId}
              />
            )}

            {isExpired && leaderboard.length >= 2 && (
              <GroupConsensusSection
                key={`consensus-${selectedGroup}-${selectedSeason}`}
                groupId={selectedGroup}
                season={selectedSeason}
                entries={leaderboard}
                currentUserId={myEntry?.userId}
              />
            )}

            {isExpired && leaderboard.length > 0 && (
              <WhatIfSimulator
                key={`whatif-${selectedGroup}-${selectedSeason}`}
                groupId={selectedGroup}
                season={selectedSeason}
                entries={leaderboard}
                rules={seasonRules}
                currentUserId={myEntry?.userId}
              />
            )}

            {myEntry && selectedGroupInfo?.seasonClosedAt && (
              <div className="flex flex-col items-stretch gap-3 rounded-2xl border border-yellow-300/30 bg-yellow-300/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Seu resumo de {selectedSeason}
                  </p>
                  <p className="text-xs text-gray-300">
                    Pódio do grupo, seu melhor e pior palpite, numa imagem para
                    compartilhar.
                  </p>
                </div>
                <RecapShareButton
                  groupId={selectedGroup}
                  groupName={selectedGroupInfo.name}
                  season={selectedSeason}
                  userId={myEntry.userId}
                />
              </div>
            )}

            {username && leaderboard.length > 0 && (
              <div className="flex flex-col items-stretch gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="bg-primary-500/15 text-primary-300 grid h-9 w-9 shrink-0 place-items-center rounded-xl">
                    {isExpired ? (
                      <FileDown className="h-4 w-4" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Exportar classificação
                    </p>
                    <p className="text-xs text-gray-400">
                      {isExpired
                        ? 'Baixe o ranking do grupo em PDF.'
                        : 'Disponível após o encerramento das apostas.'}
                    </p>
                  </div>
                </div>
                <ExportGroupPDFDropdown
                  groupName={selectedGroupInfo?.name ?? ''}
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

        {/* Closed seasons only: nothing secret, shown whatever the deadline. */}
        {selectedGroup && (
          <HallOfFame key={selectedGroup} groupId={selectedGroup} />
        )}

        {showContent && columns.length > 0 && (
          <InfoCard
            rules={columns}
            year={selectedSeason}
            groupId={selectedGroup || undefined}
          />
        )}
      </div>
    </div>
  )
}
