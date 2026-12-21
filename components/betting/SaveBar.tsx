'use client'

import { useCountdown } from '@/lib/hooks/useCountdown'
import { useOnlineStatus } from '@/lib/hooks/useOnlineStatus'
import { cn } from '@/lib/utils'
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  RotateCcw,
  Save,
  WifiOff,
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
  /** Moment bets close for the selected group (drives the countdown). */
  deadline: Date | null
  /** Unsaved changes are safely stored on this device. */
  draftSaved: boolean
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
  deadline,
  draftSaved,
  onSave,
  onReset,
}: SaveBarProps) {
  const countdown = useCountdown(isExpired ? null : deadline)
  const online = useOnlineStatus()

  const status = (() => {
    if (isExpired) {
      return { icon: Lock, text: 'Apostas encerradas', tone: 'text-gray-300' }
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
    return { icon: Check, text: 'Aposta salva', tone: 'text-primary-200' }
  })()

  const StatusIcon = status.icon

  return (
    // Below lg the MobileTabBar (4rem + safe area) is fixed at the bottom:
    // the bar sits right above it. Safe area: não fica colado no indicador
    // de início do iPhone.
    <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 lg:bottom-[calc(1rem+env(safe-area-inset-bottom))]">
      <div className="border-primary-500/30 flex flex-col gap-3 rounded-2xl border bg-[#101718]/95 p-3 shadow-[0_-8px_40px_rgba(0,0,0,0.5)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0 px-1" aria-live="polite">
          <p
            className={cn(
              'flex items-center gap-2 text-sm font-semibold',
              status.tone
            )}
          >
            <StatusIcon className="h-4 w-4 shrink-0" />
            <span className="min-w-0 truncate">{status.text}</span>
          </p>
          {hasChanges && draftSaved && !isExpired && (
            <p className="text-primary-200/80 mt-0.5 flex items-center gap-1 text-xs">
              <Check className="h-3 w-3" />
              Rascunho salvo neste aparelho
            </p>
          )}
          <p className="mt-0.5 truncate text-xs text-gray-400">
            {countdown && (
              <span
                className={cn(
                  'font-semibold',
                  countdown.urgent ? 'text-yellow-200' : 'text-gray-200'
                )}
              >
                Fecha em {countdown.label} ·{' '}
              </span>
            )}
            {targetLabel} · {deadlineMessage}
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          {canReset && (
            <button
              type="button"
              onClick={onReset}
              disabled={isSaving}
              className="btn-ghost min-h-11 flex-1 rounded-xl border border-white/10 text-gray-200 hover:bg-white/10 sm:flex-none"
            >
              <RotateCcw className="h-4 w-4" />
              Desfazer
            </button>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={!hasChanges || isSaving || isExpired || !online}
            className="btn-primary min-h-11 flex-[2] rounded-xl px-4 py-2.5 whitespace-nowrap sm:flex-none sm:px-8"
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
            ) : !online ? (
              <>
                <WifiOff className="h-4 w-4" />
                Sem conexão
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
