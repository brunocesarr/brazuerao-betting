'use client'

import { cn } from '@/lib/utils'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

type Tone = 'error' | 'success' | 'info'

const TONES: Record<
  Tone,
  { box: string; icon: typeof AlertTriangle; iconTone: string }
> = {
  error: {
    box: 'border-red-500/30 bg-red-500/[0.08] text-red-100',
    icon: AlertTriangle,
    iconTone: 'text-red-300',
  },
  success: {
    box: 'border-primary-400/30 bg-primary-500/[0.08] text-primary-50',
    icon: CheckCircle2,
    iconTone: 'text-primary-300',
  },
  info: {
    box: 'border-yellow-300/25 bg-yellow-300/[0.06] text-yellow-100',
    icon: Info,
    iconTone: 'text-yellow-300',
  },
}

interface AuthAlertProps {
  tone?: Tone
  title?: string
  message: string
  onDismiss?: () => void
}

export function AuthAlert({
  tone = 'error',
  title,
  message,
  onDismiss,
}: AuthAlertProps) {
  const { box, icon: Icon, iconTone } = TONES[tone]

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className={cn(
        'animate-fade-in flex items-start gap-3 rounded-2xl border p-3.5 text-sm',
        box
      )}
    >
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconTone)} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <p className={cn(title && 'mt-0.5 opacity-90')}>{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar alerta"
          className="-m-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg opacity-70 transition-opacity hover:bg-white/10 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
