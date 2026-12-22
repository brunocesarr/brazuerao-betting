'use client'

import TeamCrest from '@/components/betting/TeamCrest'
import { getBetZone } from '@/components/betting/zones'
import { cn } from '@/lib/utils'
import { type TeamPrediction } from '@/types'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Lock,
} from 'lucide-react'
import { memo } from 'react'

interface SortableTableRowProps {
  pred: TeamPrediction
  index: number
  total: number
  disabled: boolean
  moveTeam: (index: number, direction: 'up' | 'down') => void
  /** Opens the "move to position…" picker for this team. */
  onPickPosition: (pred: TeamPrediction) => void
  /** Positions gained (+) or lost (-) compared to the saved bet; null hides it. */
  delta?: number | null
  /** What `delta` compares against, for its tooltip. */
  deltaReference?: string
  /** Tap-to-swap mode: the row is a big tap target instead of a drag item. */
  swapMode?: boolean
  /** This team was tapped first and waits for its swap partner. */
  isSwapSource?: boolean
  /** Name of the team waiting to be swapped (for the screen-reader label). */
  swapSourceName?: string | null
  onSwapTap?: (pred: TeamPrediction) => void
}

const MOVE_BUTTON =
  'hover:bg-primary-600 hover:border-primary-500 grid h-11 w-9 place-items-center rounded-lg border border-white/10 bg-white/5 text-gray-200 transition-all hover:text-white active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-10 sm:w-10'

function SortableTableRow({
  pred,
  index,
  total,
  disabled,
  moveTeam,
  onPickPosition,
  delta = null,
  deltaReference = 'a última aposta salva',
  swapMode = false,
  isSwapSource = false,
  swapSourceName = null,
  onSwapTap,
}: SortableTableRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: pred.teamId, disabled: disabled || swapMode })

  const zone = getBetZone(pred.position, total)
  const interactiveSwap = swapMode && !disabled

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
  }

  /**
   * Mobile: o badge vai para a 2ª linha (embaixo do nome), liberando largura
   * para o nome do time. Desktop: mantém a posição original na linha.
   */
  const deltaBadge = (extra: string) =>
    delta !== null && delta !== 0 ? (
      <span
        className={cn(
          'inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
          delta > 0
            ? 'bg-primary-400/15 text-primary-200'
            : 'bg-red-500/15 text-red-300',
          extra
        )}
        title={
          delta > 0
            ? `Subiu ${delta} posição(ões) em relação a ${deltaReference}`
            : `Desceu ${Math.abs(delta)} posição(ões) em relação a ${deltaReference}`
        }
      >
        {delta > 0 ? (
          <ArrowUp className="h-3 w-3" />
        ) : (
          <ArrowDown className="h-3 w-3" />
        )}
        {Math.abs(delta)}
      </span>
    ) : null

  const teamInfo = (
    <>
      <TeamCrest src={pred.shieldUrl} name={pred.teamName} size={30} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white sm:text-base">
          {pred.teamName}
        </p>
        <p className="hidden text-[11px] font-medium tracking-wider text-gray-400 uppercase sm:block">
          {zone.label}
        </p>
        {deltaBadge('mt-0.5 sm:hidden')}
      </div>
    </>
  )

  const swapLabel = isSwapSource
    ? `${pred.teamName} selecionado. Toque de novo para cancelar`
    : swapSourceName
      ? `Trocar ${swapSourceName} com ${pred.teamName}`
      : `Selecionar ${pred.teamName} para trocar de lugar`

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        'relative flex items-center gap-1.5 rounded-xl border py-2 pr-1.5 pl-2 transition-[background-color,border-color,box-shadow] duration-200 sm:gap-3 sm:pr-3 sm:pl-3',
        zone.row,
        !disabled && 'hover:border-primary-400/40',
        isDragging &&
          'ring-primary-400 scale-[1.01] bg-[#132324] shadow-2xl ring-2',
        isSwapSource && 'bg-yellow-300/10 ring-2 ring-yellow-300'
      )}
    >
      {/* Zone accent */}
      <span
        aria-hidden
        className={cn('absolute inset-y-2 left-0 w-1 rounded-r-full', zone.bar)}
      />

      {/* Drag handle (only the handle drags, so the page still scrolls on touch) */}
      {disabled ? (
        <span
          className="grid h-10 w-6 shrink-0 place-items-center text-gray-600 sm:w-7"
          aria-hidden
        >
          <Lock className="h-4 w-4" />
        </span>
      ) : swapMode ? (
        <span
          aria-hidden
          className={cn(
            'grid h-11 w-8 shrink-0 place-items-center',
            isSwapSource ? 'text-yellow-300' : 'text-gray-500'
          )}
        >
          <ArrowLeftRight className="h-4 w-4" />
        </span>
      ) : (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Arrastar ${pred.teamName}, posição ${pred.position}`}
          title="Arraste para reordenar"
          // 40×44 hit area (was 28px wide): easier to grab with a thumb.
          className="hover:text-primary-300 -ml-1 grid h-11 w-10 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-gray-400 transition-colors hover:bg-white/5 active:cursor-grabbing active:bg-white/10"
        >
          <GripVertical className="h-5 w-5" />
        </button>
      )}

      {/* Position (tap to pick a new position) */}
      {disabled ? (
        <span
          className={cn(
            'grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-black tabular-nums sm:h-10 sm:w-10 sm:text-base',
            zone.badge
          )}
        >
          {pred.position}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onPickPosition(pred)}
          aria-label={`${pred.teamName} está em ${pred.position}º. Escolher outra posição`}
          title="Mover para a posição…"
          className="grid h-11 w-9 shrink-0 place-items-center sm:w-10"
        >
          <span
            className={cn(
              'grid h-8 w-8 place-items-center rounded-lg text-xs font-black tabular-nums ring-white/30 transition-shadow hover:ring-2 sm:h-10 sm:w-10 sm:text-base',
              zone.badge
            )}
          >
            {pred.position}
          </span>
        </button>
      )}

      {/* Team (whole area is the tap target in swap mode) */}
      {interactiveSwap ? (
        <button
          type="button"
          onClick={() => onSwapTap?.(pred)}
          aria-pressed={isSwapSource}
          aria-label={swapLabel}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-lg text-left active:bg-white/5 sm:gap-3"
        >
          {teamInfo}
        </button>
      ) : (
        teamInfo
      )}

      {/* Movement vs saved bet (desktop) */}
      {deltaBadge('hidden sm:inline-flex')}

      {/* Move buttons (alternative to dragging) */}
      {!disabled && !swapMode && (
        <div className="flex shrink-0 gap-1">
          <button
            type="button"
            onClick={() => moveTeam(index, 'up')}
            disabled={index === 0}
            aria-label={`Mover ${pred.teamName} para cima`}
            className={MOVE_BUTTON}
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => moveTeam(index, 'down')}
            disabled={index === total - 1}
            aria-label={`Mover ${pred.teamName} para baixo`}
            className={MOVE_BUTTON}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      )}
    </li>
  )
}

export default memo(SortableTableRow)
