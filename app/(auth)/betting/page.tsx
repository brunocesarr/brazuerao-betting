'use client'

import { BetGroupSelectSimple } from '@/components/betting/BetGroupSelect'
import BettingEmptyState from '@/components/betting/BettingEmptyState'
import BettingHeader, {
  type BettingStatus,
} from '@/components/betting/BettingHeader'
import { restrictToVerticalAxis } from '@/components/betting/dnd'
import PositionPickerDialog from '@/components/betting/PositionPickerDialog'
import PredictionSummary from '@/components/betting/PredictionSummary'
import SaveBar from '@/components/betting/SaveBar'
import SortableTableRow from '@/components/betting/SortableTableRow'
import SpecialPicksSection from '@/components/betting/SpecialPicksSection'
import ZoneLegend from '@/components/betting/ZoneLegend'
import { LoadingState } from '@/components/shared/LoadingState'
import OfflineBanner from '@/components/shared/OfflineBanner'
import RetryError from '@/components/shared/RetryError'
import { Switch } from '@/components/ui/switch'
import {
  applyDraftOrder,
  draftKey,
  moveToIndex,
  parseDraft,
  sameOrder,
} from '@/lib/bet-draft'
import { useAuth } from '@/lib/contexts/AuthContext'
import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { useToast } from '@/lib/contexts/ToastContext'
import { useBetDeadline } from '@/lib/hooks/useBetDeadline'
import { cn } from '@/lib/utils'
import {
  getActiveSeasonTeams,
  type SeasonTeamsSource,
} from '@/services/standings.service'
import {
  type TeamPositionAPIResponse,
  type TeamPrediction,
  type UserBetAPIResponse,
} from '@/types'
import { type UserBetGroup } from '@/types/domain'
import { isBetOutdated, normalizeTeamName } from '@/utils/team-name.utils'
import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  ChevronRight,
  DoorClosedLockedIcon,
  GripVertical,
  RefreshCw,
  Repeat2,
} from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

/** Short haptic tick on Android (iOS Safari ignores it). */
const vibrate = () => {
  try {
    navigator.vibrate?.(12)
  } catch {
    // Not supported: haptics are a nice-to-have.
  }
}

/**
 * useSearchParams() must sit under a <Suspense> boundary, otherwise the
 * static prerender of this route fails at build time
 * (missing-suspense-with-csr-bailout).
 */
export default function BettingPage() {
  return (
    <Suspense fallback={<LoadingState message="Carregando..." />}>
      <BettingContent />
    </Suspense>
  )
}

interface TeamListInfo {
  source: SeasonTeamsSource
  sourceYear: number
}

/** drag: handle + arrows + position picker. swap: tap two teams to swap them. */
type ReorderMode = 'drag' | 'swap'

function BettingContent() {
  const {
    user,
    userBets,
    userGroups,
    isLoading: authLoading,
    saveMyBet,
  } = useAuth()
  const {
    season,
    year: seasonYear,
    betsCloseAt,
    isLoading: seasonLoading,
  } = useSeason()
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()
  const params = useSearchParams()

  const [savedPredictions, setSavedPredictions] = useState<TeamPrediction[]>([])
  const [predictions, setPredictions] = useState<TeamPrediction[]>([])
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [saveForAll, setSaveForAll] = useState<boolean>(true)
  const [isLoadingBet, setIsLoadingBet] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  /** Where the team list came from (provisional lists get a warning). */
  const [teamListInfo, setTeamListInfo] = useState<TeamListInfo | null>(null)
  /** The saved bet does not have the same teams as the current list. */
  const [betOutdated, setBetOutdated] = useState(false)
  /** The user reordered something in this session (unsaved-changes guard). */
  const [touched, setTouched] = useState(false)
  /** Loading the team list / bet failed (shows a retry button). */
  const [loadFailed, setLoadFailed] = useState(false)
  /** Team being moved through the position picker. */
  const [pickerPred, setPickerPred] = useState<TeamPrediction | null>(null)
  /** Unsaved order is stored on this device. */
  const [draftSaved, setDraftSaved] = useState(false)
  const [reorderMode, setReorderMode] = useState<ReorderMode>('drag')
  /** First team tapped in swap mode. */
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null)

  /** Latest load request: answers from older requests are ignored. */
  const loadRequestRef = useRef(0)
  /** The target group is chosen once; later data refreshes keep it. */
  const initializedRef = useRef(false)
  /** Synchronous double-tap guard (state updates are async). */
  const savingRef = useRef(false)
  /** Latest predictions for the screen-reader announcements. */
  const predictionsRef = useRef<TeamPrediction[]>([])
  /** Latest loadPredictions, so effects never call a stale closure. */
  const loadPredictionsRef = useRef<(groupId: string | null) => Promise<void>>(
    async () => {}
  )

  const { isExpired: isGroupExpired, deadline } = useBetDeadline(
    selectedGroupId,
    userGroups
  )

  // The server rejects writes while the active season is FINISHED or
  // UPCOMING (409). Reflect it in the UI too, including "save for all".
  const isSeasonFinished = season?.status === 'FINISHED'
  const isSeasonUpcoming = season?.status === 'UPCOMING'
  const isSeasonClosed = isSeasonFinished || isSeasonUpcoming
  const isExpired = isGroupExpired || isSeasonClosed
  const teamsUnavailable = teamListInfo?.source === 'none'
  const isProvisionalList = teamListInfo?.source === 'provisional'
  const swapMode = reorderMode === 'swap' && !isExpired

  // Only the handle drags (it has touch-action: none), so the page keeps
  // scrolling normally on touch; PointerSensor covers mouse, pen and touch.
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const currentDraftKey = draftKey(
    user?.id,
    seasonYear,
    saveForAll ? null : selectedGroupId
  )

  const hasChanges = useMemo(() => {
    if (isExpired) return false
    // An outdated bet must be saved again even if nothing was moved.
    if (betOutdated && predictions.length > 0) return true
    if (savedPredictions.length === 0 && predictions.length > 0) return true
    return JSON.stringify(predictions) !== JSON.stringify(savedPredictions)
  }, [predictions, savedPredictions, isExpired, betOutdated])

  /** Saved position of each team, to show gains/losses per row. */
  const savedPositionByTeam = useMemo(
    () => new Map(savedPredictions.map((p) => [p.teamName, p.position])),
    [savedPredictions]
  )

  const changedCount = useMemo(() => {
    if (savedPredictions.length === 0) return 0
    return predictions.filter(
      (p) => savedPositionByTeam.get(p.teamName) !== p.position
    ).length
  }, [predictions, savedPredictions.length, savedPositionByTeam])

  const hasSavedBet = savedPredictions.length > 0
  const canReset = hasSavedBet && changedCount > 0 && !isExpired

  const swapSourceName = swapSourceId
    ? (predictions.find((p) => p.teamId === swapSourceId)?.teamName ?? null)
    : null

  const selectedGroup = userGroups.find(
    (group) => group.groupId === selectedGroupId
  )
  const targetLabel = saveForAll
    ? userGroups.length > 1
      ? 'Todos os grupos'
      : (userGroups[0]?.name ?? 'Aposta padrão')
    : (selectedGroup?.name ?? 'Selecione um grupo')

  const bettingStatus: BettingStatus = isSeasonFinished
    ? 'finished'
    : isSeasonUpcoming
      ? 'upcoming'
      : isExpired
        ? 'closed'
        : 'open'

  const getMostRecentBet = (
    bets: UserBetAPIResponse[]
  ): UserBetAPIResponse | null => {
    if (bets.length === 0) return null

    return [...bets].sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    )[0]
  }

  const getMostRecentGroup = (groups: UserBetGroup[]): UserBetGroup | null => {
    if (groups.length === 0) return null

    return [...groups].sort(
      (a, b) =>
        new Date(b.deadlineAt).getTime() - new Date(a.deadlineAt).getTime()
    )[0]
  }

  const initializeBettingData = useCallback(() => {
    const mostRecentBet = getMostRecentBet(userBets)
    const mostRecentGroup = getMostRecentGroup(userGroups)
    const groupIdParam = params.get('groupId')
    const initialGroupId =
      groupIdParam ?? mostRecentBet?.groupId ?? mostRecentGroup?.groupId ?? null

    setSelectedGroupId(initialGroupId)
    setSaveForAll(!initialGroupId)
  }, [userBets, userGroups, params])

  const findUserBet = (bets: UserBetAPIResponse[], groupId: string | null) => {
    return bets.find((bet) => bet.groupId === groupId)
  }

  /**
   * Lays the team list out in the order of the user's bet. Teams missing
   * from the bet (e.g. promoted teams) keep their list position and go after
   * the bet's teams on ties; teams no longer in the list are dropped.
   * Positions are re-numbered 1..n so they never collide.
   */
  const createPredictions = (
    brazilianTable: TeamPositionAPIResponse[],
    userBet?: UserBetAPIResponse
  ): TeamPrediction[] => {
    const betIndex = new Map(
      (userBet?.predictions ?? []).map((name, index) => [
        normalizeTeamName(name),
        index,
      ])
    )

    const rows = brazilianTable.map(
      (team: TeamPositionAPIResponse, index: number) => {
        const predIndex = betIndex.get(normalizeTeamName(team.name))
        return {
          inBet: predIndex !== undefined,
          prediction: {
            teamId: String(index),
            teamName: team.name,
            position: predIndex !== undefined ? predIndex + 1 : team.position,
            shieldUrl: team.shield,
          },
        }
      }
    )

    return rows
      .sort(
        (a, b) =>
          a.prediction.position - b.prediction.position ||
          Number(b.inBet) - Number(a.inBet)
      )
      .map((row, index) => ({ ...row.prediction, position: index + 1 }))
  }

  const loadPredictions = useCallback(
    async (groupId: string | null) => {
      // Switching groups quickly fires several loads: only the latest one
      // may touch the state, or an older answer could show (and then save)
      // the wrong group's order.
      const requestId = ++loadRequestRef.current
      const isStale = () => requestId !== loadRequestRef.current

      try {
        setIsLoadingBet(true)
        setTouched(false)
        setSwapSourceId(null)

        // Teams of the ACTIVE season (not just whatever the live source
        // shows, which is last year's table until the new league starts).
        const seasonTeams = await getActiveSeasonTeams()
        if (isStale()) return

        const brazilianTable = seasonTeams.teams
        const userBet = findUserBet(userBets, groupId)
        const predictions = createPredictions(brazilianTable, userBet)

        setTeamListInfo({
          source: seasonTeams.source,
          sourceYear: seasonTeams.sourceYear,
        })
        setBetOutdated(
          !!userBet &&
            brazilianTable.length > 0 &&
            isBetOutdated(
              userBet.predictions,
              brazilianTable.map((team) => team.name)
            )
        )

        // Only show predictions if not expired OR if user already has a bet OR if saving for all
        const shouldShowPredictions =
          !isExpired || !!userBet || saveForAll || (!saveForAll && !groupId)

        // Restore an unsaved draft from this device, if it still matches the
        // current team list and differs from what is saved.
        let shown = predictions
        let restored = false
        if (shouldShowPredictions && !isExpired) {
          const key = draftKey(
            user?.id,
            seasonYear,
            saveForAll ? null : groupId
          )
          try {
            const draft = parseDraft(
              window.localStorage.getItem(key),
              Date.now()
            )
            const applied = draft && applyDraftOrder(predictions, draft.teams)
            if (
              applied &&
              !sameOrder(
                applied.map((p) => p.teamName),
                predictions.map((p) => p.teamName)
              )
            ) {
              shown = applied
              restored = true
            } else if (draft) {
              window.localStorage.removeItem(key)
            }
          } catch {
            // Corrupt or blocked storage: ignore the draft.
          }
        }

        setLoadFailed(false)
        setPredictions(shouldShowPredictions ? shown : [])
        setSavedPredictions(userBet ? predictions : [])
        setTouched(restored)
        setDraftSaved(restored)
        if (restored) {
          showToast({
            message: 'Rascunho restaurado. Revise e salve a aposta.',
            type: 'info',
          })
        }
      } catch (error) {
        if (isStale()) return
        console.error('Failed to load predictions:', error)
        showToast({
          message: 'Erro ao carregar previsões',
          type: 'error',
        })
        setLoadFailed(true)
        setTeamListInfo(null)
        setBetOutdated(false)
        setPredictions([])
        setSavedPredictions([])
      } finally {
        if (!isStale()) setIsLoadingBet(false)
      }
    },
    [userBets, isExpired, saveForAll, showToast, user?.id, seasonYear]
  )

  // ==========================================================================
  // EFFECTS
  // ==========================================================================

  useEffect(() => {
    loadPredictionsRef.current = loadPredictions
  }, [loadPredictions])

  useEffect(() => {
    predictionsRef.current = predictions
  }, [predictions])

  // Pick the target group once. Refreshes after a save must not move the
  // user to another group (or switch "save for all" off); only re-pick if
  // the selected group disappeared (left/deleted).
  useEffect(() => {
    if (authLoading || isSaving) return
    const selectionGone =
      selectedGroupId !== null &&
      !userGroups.some((group) => group.groupId === selectedGroupId)
    if (initializedRef.current && !selectionGone) return
    initializedRef.current = true
    initializeBettingData()
  }, [
    userBets,
    userGroups,
    authLoading,
    isSaving,
    selectedGroupId,
    initializeBettingData,
  ])

  useEffect(() => {
    if (!authLoading && !savingRef.current) {
      void loadPredictionsRef.current(selectedGroupId)
    }
  }, [selectedGroupId, authLoading])

  // Warn before leaving the page with reordered, unsaved predictions.
  useEffect(() => {
    if (!touched || !hasChanges) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [touched, hasChanges])

  // Autosave: keep the unsaved order on this device so a dropped connection or
  // an accidental reload does not lose a 20-team table. Cleared on save/reset.
  useEffect(() => {
    if (isExpired || isLoadingBet) return
    const timer = setTimeout(() => {
      try {
        if (touched && hasChanges) {
          window.localStorage.setItem(
            currentDraftKey,
            JSON.stringify({
              teams: predictions.map((p) => p.teamName),
              savedAt: Date.now(),
            })
          )
          setDraftSaved(true)
        } else if (!hasChanges) {
          window.localStorage.removeItem(currentDraftKey)
          setDraftSaved(false)
        }
      } catch {
        // Storage full or blocked (private mode): the draft is best-effort.
        setDraftSaved(false)
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [
    predictions,
    touched,
    hasChanges,
    isExpired,
    isLoadingBet,
    currentDraftKey,
  ])

  // ==========================================================================
  // HANDLERS
  // ==========================================================================

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      if (isExpired) return

      const { active, over } = event
      if (!over || active.id === over.id) return

      setTouched(true)
      setPredictions((items) => {
        const oldIndex = items.findIndex((item) => item.teamId === active.id)
        const newIndex = items.findIndex((item) => item.teamId === over.id)
        const newItems = arrayMove(items, oldIndex, newIndex)

        return newItems.map((pred, idx) => ({
          ...pred,
          position: idx + 1,
        }))
      })
      vibrate()
    },
    [isExpired]
  )

  const moveTeam = useCallback(
    (index: number, direction: 'up' | 'down') => {
      if (isExpired) return

      const targetIndex = direction === 'up' ? index - 1 : index + 1
      if (targetIndex < 0 || targetIndex >= predictions.length) return

      setTouched(true)
      setPredictions((items) => {
        const newItems = [...items]
        ;[newItems[index], newItems[targetIndex]] = [
          newItems[targetIndex],
          newItems[index],
        ]

        return newItems.map((pred, idx) => ({
          ...pred,
          position: idx + 1,
        }))
      })
    },
    [predictions.length, isExpired]
  )

  /** "Move to position…" picker: jumps a team straight to `position`. */
  const moveTeamToPosition = useCallback(
    (position: number) => {
      if (isExpired || !pickerPred) return
      const from = predictions.findIndex((p) => p.teamId === pickerPred.teamId)
      setPickerPred(null)
      if (from === -1 || position - 1 === from) return
      setTouched(true)
      setPredictions((items) => moveToIndex(items, from, position - 1))
      vibrate()
    },
    [isExpired, pickerPred, predictions]
  )

  /**
   * Swap mode: first tap selects a team, second tap swaps both. Much faster
   * than dragging a team across the whole table on a phone.
   */
  const handleSwapTap = useCallback(
    (pred: TeamPrediction) => {
      if (isExpired) return

      if (!swapSourceId) {
        setSwapSourceId(pred.teamId)
        vibrate()
        return
      }
      if (swapSourceId === pred.teamId) {
        setSwapSourceId(null)
        return
      }

      const sourceId = swapSourceId
      setSwapSourceId(null)
      setTouched(true)
      setPredictions((items) => {
        const a = items.findIndex((item) => item.teamId === sourceId)
        const b = items.findIndex((item) => item.teamId === pred.teamId)
        if (a === -1 || b === -1) return items
        const next = [...items]
        ;[next[a], next[b]] = [next[b], next[a]]
        return next.map((item, idx) => ({ ...item, position: idx + 1 }))
      })
      vibrate()
    },
    [isExpired, swapSourceId]
  )

  const changeReorderMode = useCallback((mode: ReorderMode) => {
    setReorderMode(mode)
    setSwapSourceId(null)
  }, [])

  /** Back to the last saved bet. */
  const resetChanges = useCallback(() => {
    if (isExpired || savedPredictions.length === 0) return
    setPredictions(savedPredictions)
    setTouched(false)
    setDraftSaved(false)
    setSwapSourceId(null)
    try {
      window.localStorage.removeItem(currentDraftKey)
    } catch {
      // ignore
    }
  }, [isExpired, savedPredictions, currentDraftKey])

  const handleSubmit = async () => {
    if (isExpired || savingRef.current) return

    if (!saveForAll && !selectedGroupId) {
      showToast({
        message: 'Por favor, selecione um grupo.',
        type: 'error',
      })
      return
    }
    const result = await confirm({
      title: saveForAll
        ? 'Atenção'
        : `Aposta: ${userGroups.find((userGroup) => userGroup.groupId === selectedGroupId)?.name}`,
      message: `Prosseguir com o salvamento da aposta? ${saveForAll ? '(Somente atualizará aqueles grupos em que está dentro do prazo de apostar)' : ''}`,
      confirmText: 'Confirmar',
      cancelText: 'Cancelar',
      variant: 'info',
    })

    if (!result || savingRef.current) return

    try {
      savingRef.current = true
      setIsSaving(true)

      const success = await saveMyBet(
        predictions.map((p) => p.teamName),
        saveForAll ? null : selectedGroupId
      )

      if (success) {
        setSavedPredictions(predictions)
        setBetOutdated(false)
        setTouched(false)
        setDraftSaved(false)
        setSwapSourceId(null)
        try {
          window.localStorage.removeItem(currentDraftKey)
        } catch {
          // ignore
        }
      }
      // On failure saveMyBet already shows the error toast; the draft stays
      // on this device so nothing is lost.
    } catch (error) {
      console.error('Failed to save bet:', error)
      showToast({
        message: 'Erro ao salvar aposta',
        type: 'error',
      })
    } finally {
      savingRef.current = false
      setIsSaving(false)
    }
  }

  const handleSelectGroupId = useCallback((groupId: string) => {
    setSelectedGroupId(groupId)
    setSaveForAll(groupId.length === 0)
  }, [])

  const handleSelectSaveForAll = useCallback((save: boolean) => {
    setSaveForAll(save)
    if (save) {
      setSelectedGroupId(null)
    }
  }, [])

  const formatDeadline = (date: Date) =>
    date.toLocaleDateString('pt-BR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })

  const deadlineMessage = () => {
    if (isSeasonFinished) {
      return `A temporada ${seasonYear} foi encerrada e não aceita mais apostas`
    }
    if (isSeasonUpcoming) {
      return `As apostas da temporada ${seasonYear} ainda não foram abertas`
    }
    if (deadline) {
      return isExpired
        ? `Apostas encerradas em ${formatDeadline(deadline)}`
        : `Você pode editar sua aposta até ${formatDeadline(deadline)}`
    }
    return 'Você pode editar sua aposta a qualquer momento durante a temporada'
  }

  /**
   * Screen-reader messages in Portuguese for keyboard drag and drop.
   * Reads the latest order from a ref, so the DndContext does not get a new
   * object (and re-render) on every reorder.
   */
  const dndAccessibility = useMemo(() => {
    const nameOf = (id: UniqueIdentifier) =>
      predictionsRef.current.find((p) => p.teamId === id)?.teamName ?? 'Time'
    const positionOf = (id: UniqueIdentifier) =>
      predictionsRef.current.findIndex((p) => p.teamId === id) + 1

    const announcements: Announcements = {
      onDragStart: ({ active }) =>
        `${nameOf(active.id)} selecionado na posição ${positionOf(active.id)}.`,
      onDragOver: ({ active, over }) =>
        over
          ? `${nameOf(active.id)} sobre a posição ${positionOf(over.id)}.`
          : undefined,
      onDragEnd: ({ active, over }) =>
        over
          ? `${nameOf(active.id)} solto na posição ${positionOf(over.id)}.`
          : `${nameOf(active.id)} solto.`,
      onDragCancel: ({ active }) =>
        `Movimento cancelado. ${nameOf(active.id)} voltou à posição ${positionOf(active.id)}.`,
    }

    return {
      announcements,
      screenReaderInstructions: {
        draggable:
          'Para pegar um time, pressione espaço ou enter. Use as setas para mover, espaço ou enter para soltar e Esc para cancelar.',
      },
    }
  }, [])

  const emptyStateByDeadlineExpired = () => {
    return userGroups.length <= 1 ? (
      <BettingEmptyState
        icon={DoorClosedLockedIcon}
        tone="danger"
        title="Eita! Parece que você esqueceu de apostar..."
        description="Todos os grupos em que você está cadastrado já encerraram suas apostas."
      />
    ) : (
      <BettingEmptyState
        icon={DoorClosedLockedIcon}
        tone="danger"
        title="Chegou tarde demais ein..."
        description="Esse grupo não está aceitando mais apostas."
      />
    )
  }

  if (authLoading) {
    return <LoadingState message="Carregando..." />
  }

  const modeButton = (active: boolean) =>
    cn(
      'flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors sm:flex-none sm:text-sm',
      active
        ? 'bg-primary-500 text-white shadow'
        : 'text-gray-300 hover:bg-white/10'
    )

  return (
    <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-10 sm:pt-10">
      <div className="container mx-auto max-w-6xl space-y-6 px-3 sm:px-4">
        <BettingHeader
          seasonYear={seasonYear}
          isSeasonLoading={seasonLoading}
          status={bettingStatus}
          deadline={deadline ?? betsCloseAt ?? null}
          teamsCount={predictions.length}
          targetLabel={targetLabel}
        />

        <OfflineBanner />

        {/* Group Selection */}
        {userGroups.length > 1 && (
          <section
            aria-label="Grupo da aposta"
            className="grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-end"
          >
            <BetGroupSelectSimple
              groups={userGroups}
              onValueChange={handleSelectGroupId}
              value={selectedGroupId ? selectedGroupId : undefined}
              disabled={saveForAll || isLoadingBet}
            />

            <label
              htmlFor="save-for-all"
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                saveForAll
                  ? 'border-primary-400/40 bg-primary-500/10'
                  : 'border-white/10 bg-black/20 hover:border-white/20'
              } ${isLoadingBet ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
            >
              <Switch
                id="save-for-all"
                checked={saveForAll}
                onCheckedChange={handleSelectSaveForAll}
                disabled={isLoadingBet}
                className="data-[state=checked]:bg-primary-500 data-[state=unchecked]:bg-white/20"
              />
              <span className="leading-tight">
                <span className="block text-sm font-semibold text-white">
                  Salvar em todos os grupos
                </span>
                <span className="block text-xs text-gray-400">
                  Atualiza só os grupos ainda dentro do prazo
                </span>
              </span>
            </label>
          </section>
        )}

        {/* The group's second-half mini-bolão takes bets after the main
            deadline: point to it while it is open. */}
        {isExpired && !saveForAll && selectedGroup && (
          <SecondHalfBanner group={selectedGroup} />
        )}

        {/* Loading State */}
        {isLoadingBet && <LoadingState message="Carregando aposta..." />}

        {/* No team list yet for the season */}
        {!isLoadingBet && teamsUnavailable && !isExpired && (
          <BettingEmptyState
            icon={CalendarClock}
            title="Os times da temporada ainda não foram definidos"
            description={`Assim que a lista de times do Brasileirão ${seasonYear} for publicada, você poderá montar sua aposta.`}
          />
        )}

        {!isLoadingBet && loadFailed && (
          <RetryError
            title="Não foi possível carregar sua aposta"
            onRetry={() => loadPredictions(selectedGroupId)}
          />
        )}

        {!isLoadingBet &&
          !loadFailed &&
          predictions.length === 0 &&
          !(teamsUnavailable && !isExpired) &&
          emptyStateByDeadlineExpired()}

        {/* Predictions */}
        {!isLoadingBet && predictions.length > 0 && (
          <>
            {/* Team list warnings */}
            {!isExpired && isProvisionalList && teamListInfo && (
              <div
                role="status"
                className="flex gap-3 rounded-2xl border border-yellow-300/30 bg-yellow-300/[0.07] p-4 text-sm text-yellow-100"
              >
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-yellow-300" />
                <p>
                  <strong>Lista provisória de times.</strong> Os times do
                  Brasileirão {seasonYear} ainda não foram confirmados, então
                  estamos mostrando os times de {teamListInfo.sourceYear}. Times
                  promovidos e rebaixados podem mudar. Volte depois para revisar
                  sua aposta.
                </p>
              </div>
            )}

            {!isExpired && betOutdated && (
              <div
                role="status"
                className="border-primary-300/30 bg-primary-300/[0.07] text-primary-50 flex gap-3 rounded-2xl border p-4 text-sm"
              >
                <RefreshCw className="text-primary-300 mt-0.5 h-5 w-5 shrink-0" />
                <p>
                  <strong>A lista de times desta temporada mudou</strong> desde
                  a sua última aposta. Revise as posições e salve novamente.
                </p>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
              <section
                aria-labelledby="ranking-title"
                className="rounded-3xl border border-white/10 bg-[#141414] p-3 shadow-xl sm:p-5"
              >
                <div className="mb-4 flex flex-col gap-3 px-1 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h2
                      id="ranking-title"
                      className="text-lg font-bold text-white sm:text-xl"
                    >
                      Sua classificação
                    </h2>
                    <p
                      aria-live="polite"
                      className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-400 sm:text-sm"
                    >
                      {isExpired ? (
                        'Visualização da sua aposta'
                      ) : swapMode ? (
                        swapSourceName ? (
                          <>
                            Agora toque no time que vai trocar de lugar com{' '}
                            <strong className="text-yellow-200">
                              {swapSourceName}
                            </strong>
                          </>
                        ) : (
                          'Toque em um time e depois em outro para trocar os dois de lugar'
                        )
                      ) : (
                        <>
                          Arraste pela alça
                          <GripVertical className="text-primary-300 h-4 w-4" />,
                          use as setas ou toque no número
                        </>
                      )}
                    </p>
                  </div>
                  <ZoneLegend />
                </div>

                {!isExpired && (
                  <div
                    role="group"
                    aria-label="Como reordenar os times"
                    className="mb-3 flex rounded-xl border border-white/10 bg-black/30 p-1 sm:inline-flex"
                  >
                    <button
                      type="button"
                      aria-pressed={reorderMode === 'drag'}
                      onClick={() => changeReorderMode('drag')}
                      className={modeButton(reorderMode === 'drag')}
                    >
                      <GripVertical className="h-4 w-4" aria-hidden />
                      Arrastar
                    </button>
                    <button
                      type="button"
                      aria-pressed={reorderMode === 'swap'}
                      onClick={() => changeReorderMode('swap')}
                      className={modeButton(reorderMode === 'swap')}
                    >
                      <ArrowLeftRight className="h-4 w-4" aria-hidden />
                      Tocar e trocar
                    </button>
                  </div>
                )}

                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  modifiers={[restrictToVerticalAxis]}
                  onDragEnd={handleDragEnd}
                  accessibility={dndAccessibility}
                >
                  <SortableContext
                    items={predictions.map((p) => p.teamId)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ol className="space-y-1.5" aria-label="Times ordenados">
                      {predictions.map((pred, index) => {
                        const savedPosition = savedPositionByTeam.get(
                          pred.teamName
                        )
                        return (
                          <SortableTableRow
                            key={pred.teamId}
                            pred={pred}
                            index={index}
                            total={predictions.length}
                            disabled={isExpired}
                            moveTeam={moveTeam}
                            onPickPosition={setPickerPred}
                            swapMode={swapMode}
                            isSwapSource={swapSourceId === pred.teamId}
                            swapSourceName={swapSourceName}
                            onSwapTap={handleSwapTap}
                            delta={
                              hasSavedBet && savedPosition !== undefined
                                ? savedPosition - pred.position
                                : null
                            }
                          />
                        )
                      })}
                    </ol>
                  </SortableContext>
                </DndContext>
              </section>

              <aside className="min-w-0 lg:sticky lg:top-24">
                <PredictionSummary predictions={predictions} />
              </aside>
            </div>

            <SpecialPicksSection
              groups={userGroups}
              preferredGroupId={selectedGroupId}
              userId={user?.id}
              teams={predictions.map((p) => p.teamName)}
              seasonClosed={isSeasonClosed}
            />

            <PositionPickerDialog
              pred={pickerPred}
              total={predictions.length}
              onPick={moveTeamToPosition}
              onClose={() => setPickerPred(null)}
            />

            <SaveBar
              hasChanges={hasChanges}
              changedCount={changedCount}
              hasSavedBet={hasSavedBet}
              isSaving={isSaving}
              isExpired={isExpired}
              canReset={canReset}
              targetLabel={targetLabel}
              deadlineMessage={deadlineMessage()}
              deadline={deadline}
              draftSaved={draftSaved}
              onSave={handleSubmit}
              onReset={resetChanges}
            />
          </>
        )}
      </div>
    </div>
  )
}

/** Link to the group's second-half mini-bolão while it takes bets. */
function SecondHalfBanner({ group }: { group: UserBetGroup }) {
  // Read once per mount: the banner only needs to know it is still open.
  const [now] = useState(() => Date.now())
  const deadline = group.secondHalfDeadlineAt
    ? new Date(group.secondHalfDeadlineAt)
    : null
  if (
    !group.secondHalfEnabled ||
    group.seasonClosedAt ||
    !deadline ||
    deadline.getTime() <= now
  ) {
    return null
  }

  return (
    <Link
      href={`/leaderboard?groupId=${encodeURIComponent(group.groupId)}#second-half`}
      className="border-primary-400/30 bg-primary-500/10 hover:bg-primary-500/15 flex items-center gap-3 rounded-2xl border p-4 transition-colors"
    >
      <span className="bg-primary-500/20 text-primary-200 grid h-10 w-10 shrink-0 place-items-center rounded-xl">
        <Repeat2 className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">
          Mini-bolão do 2º turno aberto
        </span>
        <span className="block text-xs text-gray-300">
          Faça um novo palpite até{' '}
          {deadline.toLocaleString('pt-BR', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}
          , com ranking próprio.
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-gray-400" aria-hidden />
    </Link>
  )
}
