'use client'

import { cn } from '@/lib/utils'
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  RotateCcw,
  Save,
} from 'lucide-react'

interface SaveBarProps {
  hasChanges: boolean
  changedCount: number
  hasSavedBet: boolean
  isSaving: boolean
  isExpired: boolean
  canReset: boolean
  targetLabel: string
  deadlineMessage: string
  onSave: () => void
  onReset: () => void
}

/** Sticky action bar: always reachable on long lists, especially on mobile. */
export default function SaveBar({
  hasChanges,
  changedCount,
  hasSavedBet,
  isSaving,
  isExpired,
  canReset,
  targetLabel,
  deadlineMessage,
  onSave,
  onReset,
}: SaveBarProps) {
  const status = (() => {
    if (isExpired) {
      return {
        icon: Lock,
        text: 'Apostas encerradas',
        tone: 'text-gray-300',
      }
    }
    if (hasChanges && hasSavedBet && changedCount > 0) {
      return {
        icon: AlertCircle,
        text: `${changedCount} ${changedCount === 1 ? 'time mudou' : 'times mudaram'} de posição`,
        tone: 'text-yellow-200',
      }
    }
    if (hasChanges && !hasSavedBet) {
      return {
        icon: AlertCircle,
        text: 'Sua aposta ainda não foi salva',
        tone: 'text-yellow-200',
      }
    }
    if (hasChanges) {
      return {
        icon: AlertCircle,
        text: 'Revise e salve sua aposta novamente',
        tone: 'text-yellow-200',
      }
    }
    return {
      icon: Check,
      text: 'Aposta salva',
      tone: 'text-primary-200',
    }
  })()

  const StatusIcon = status.icon

  return (
    <div className="sticky bottom-3 z-30 sm:bottom-4">
      <div className="border-primary-500/30 flex flex-col gap-3 rounded-2xl border bg-[#101718]/90 p-3 shadow-[0_-8px_40px_rgba(0,0,0,0.5)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0 px-1" aria-live="polite">
          <p
            className={cn(
              'flex items-center gap-2 text-sm font-semibold',
              status.tone
            )}
          >
            <StatusIcon className="h-4 w-4 shrink-0" />
            {status.text}
          </p>
          <p className="mt-0.5 truncate text-xs text-gray-400">
            {targetLabel} · {deadlineMessage}
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          {canReset && (
            <button
              type="button"
              onClick={onReset}
              disabled={isSaving}
              className="btn-ghost flex-1 rounded-xl border border-white/10 text-gray-200 hover:bg-white/10 sm:flex-none"
            >
              <RotateCcw className="h-4 w-4" />
              Desfazer
            </button>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={!hasChanges || isSaving || isExpired}
            className="btn-primary flex-[2] rounded-xl px-6 py-3 sm:flex-none sm:px-8"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Salvando...
              </>
            ) : isExpired ? (
              <>
                <Lock className="h-4 w-4" />
                Apostas Encerradas
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Salvar Aposta
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
