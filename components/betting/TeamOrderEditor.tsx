'use client'

import PositionPickerDialog from '@/components/betting/PositionPickerDialog'
import SortableTableRow from '@/components/betting/SortableTableRow'
import { restrictToVerticalAxis } from '@/components/betting/dnd'
import { cn } from '@/lib/utils'
import { type TeamPrediction } from '@/types'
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
import { ArrowLeftRight, GripVertical } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type ReorderMode = 'drag' | 'swap'

const modeButton = (active: boolean) =>
  cn(
    'flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors sm:flex-none sm:text-sm',
    active
      ? 'bg-primary-500 text-white shadow'
      : 'text-gray-300 hover:bg-white/10'
  )

interface TeamOrderEditorProps {
  /** Teams top to bottom; `position` is 1-based. teamId must be unique. */
  predictions: TeamPrediction[]
  /** Receives the new order (positions renumbered by the caller). */
  onChange: (next: TeamPrediction[]) => void
  /** Accessible name of the list. */
  label: string
  /** Positions gained against a reference (null = no badge). */
  deltaOf?: (pred: TeamPrediction) => number | null
  /** What the badge compares with, e.g. "a tabela real". */
  deltaReference?: string
  disabled?: boolean
}

/**
 * A table of teams to reorder: drag (handle, arrows, tap the position) or
 * "tap two teams to swap them", which beats dragging across 20 rows on a
 * phone. Shared by the "what if" simulator and the second-half bet.
 */
export default function TeamOrderEditor({
  predictions,
  onChange,
  label,
  deltaOf,
  deltaReference,
  disabled = false,
}: TeamOrderEditorProps) {
  const [pickerPred, setPickerPred] = useState<TeamPrediction | null>(null)
  const [mode, setMode] = useState<ReorderMode>('drag')
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null)

  // Handlers and screen-reader messages read the latest order from a ref,
  // so the DndContext does not get new props on every reorder.
  const predictionsRef = useRef(predictions)
  useEffect(() => {
    predictionsRef.current = predictions
  }, [predictions])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const handleDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      if (!over || active.id === over.id) return
      const items = predictionsRef.current
      const from = items.findIndex((item) => item.teamId === active.id)
      const to = items.findIndex((item) => item.teamId === over.id)
      onChange(arrayMove(items, from, to))
    },
    [onChange]
  )

  const moveTeam = useCallback(
    (index: number, direction: 'up' | 'down') => {
      const items = predictionsRef.current
      const target = direction === 'up' ? index - 1 : index + 1
      if (target < 0 || target >= items.length) return
      onChange(arrayMove(items, index, target))
    },
    [onChange]
  )

  /** Swap mode: first tap picks a team, second tap swaps both. */
  const handleSwapTap = useCallback(
    (pred: TeamPrediction) => {
      if (!swapSourceId) {
        setSwapSourceId(pred.teamId)
        return
      }
      setSwapSourceId(null)
      if (swapSourceId === pred.teamId) return

      const items = [...predictionsRef.current]
      const a = items.findIndex((item) => item.teamId === swapSourceId)
      const b = items.findIndex((item) => item.teamId === pred.teamId)
      if (a === -1 || b === -1) return
      ;[items[a], items[b]] = [items[b], items[a]]
      onChange(items)
    },
    [swapSourceId, onChange]
  )

  const changeMode = (next: ReorderMode) => {
    setMode(next)
    setSwapSourceId(null)
  }

  const moveToPosition = (position: number) => {
    if (!pickerPred) return
    const items = predictionsRef.current
    const from = items.findIndex((item) => item.teamId === pickerPred.teamId)
    onChange(arrayMove(items, from, position - 1))
    setPickerPred(null)
  }

  const swapSourceName =
    predictions.find((pred) => pred.teamId === swapSourceId)?.teamName ?? null

  const accessibility = useMemo(() => {
    const nameOf = (id: UniqueIdentifier) =>
      predictionsRef.current.find((p) => p.teamId === id)?.teamName ??
      String(id)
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

  return (
    <>
      <div
        role="group"
        aria-label="Como mexer na tabela"
        className="mb-3 flex rounded-xl border border-white/10 bg-black/30 p-1 sm:inline-flex"
      >
        <button
          type="button"
          aria-pressed={mode === 'drag'}
          onClick={() => changeMode('drag')}
          disabled={disabled}
          className={modeButton(mode === 'drag')}
        >
          <GripVertical className="h-4 w-4" aria-hidden />
          Arrastar
        </button>
        <button
          type="button"
          aria-pressed={mode === 'swap'}
          onClick={() => changeMode('swap')}
          disabled={disabled}
          className={modeButton(mode === 'swap')}
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden />
          Tocar e trocar
        </button>
      </div>
      {mode === 'swap' && (
        <p className="mb-3 px-1 text-xs text-gray-400" aria-live="polite">
          {swapSourceName
            ? `Agora toque no time que vai trocar de lugar com ${swapSourceName}.`
            : 'Toque em um time e depois em outro para trocar os dois de lugar.'}
        </p>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={handleDragEnd}
        accessibility={accessibility}
      >
        <SortableContext
          items={predictions.map((p) => p.teamId)}
          strategy={verticalListSortingStrategy}
        >
          <ol className="space-y-1.5" aria-label={label}>
            {predictions.map((pred, index) => (
              <SortableTableRow
                key={pred.teamId}
                pred={pred}
                index={index}
                total={predictions.length}
                disabled={disabled}
                moveTeam={moveTeam}
                onPickPosition={setPickerPred}
                swapMode={mode === 'swap'}
                isSwapSource={swapSourceId === pred.teamId}
                swapSourceName={swapSourceName}
                onSwapTap={handleSwapTap}
                delta={deltaOf ? deltaOf(pred) : null}
                deltaReference={deltaReference}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      <PositionPickerDialog
        pred={pickerPred}
        total={predictions.length}
        onPick={moveToPosition}
        onClose={() => setPickerPred(null)}
      />
    </>
  )
}
