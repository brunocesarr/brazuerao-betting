'use client'

import { cn } from '@/lib/utils'
import {
  AlertCircle,
  ArrowBigUp,
  CheckCircle2,
  Eye,
  EyeOff,
  type LucideIcon,
} from 'lucide-react'
import {
  forwardRef,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  useState,
} from 'react'

interface AuthFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string
  label: string
  icon?: LucideIcon
  error?: string
  success?: boolean
  helperText?: ReactNode
  /** Adds a show/hide button (for type="password"). */
  revealable?: boolean
  /** Element at the right of the label (e.g. "Esqueceu a senha?"). */
  labelAction?: ReactNode
}

/** Dark input for the auth pages (works with react-hook-form `register`). */
export const AuthField = forwardRef<HTMLInputElement, AuthFieldProps>(
  (
    {
      id,
      label,
      icon: Icon,
      error,
      success = false,
      helperText,
      revealable = false,
      labelAction,
      type = 'text',
      className,
      onKeyUp,
      onKeyDown,
      onBlur,
      ...props
    },
    ref
  ) => {
    const [visible, setVisible] = useState(false)
    const [capsLock, setCapsLock] = useState(false)

    const isPassword = type === 'password'
    const hasError = !!error
    const showSuccess = success && !hasError
    const inputType = isPassword && revealable && visible ? 'text' : type

    const trackCapsLock = (event: KeyboardEvent<HTMLInputElement>) => {
      if (isPassword) setCapsLock(event.getModifierState?.('CapsLock') ?? false)
    }

    const describedBy =
      [
        hasError ? `${id}-error` : null,
        !hasError && helperText ? `${id}-helper` : null,
      ]
        .filter(Boolean)
        .join(' ') || undefined

    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={id} className="text-sm font-semibold text-gray-200">
            {label}
          </label>
          {labelAction}
        </div>

        <div className="relative">
          {Icon && (
            <Icon
              aria-hidden
              className={cn(
                'pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 transition-colors',
                hasError ? 'text-red-300' : 'text-gray-500'
              )}
            />
          )}
          <input
            ref={ref}
            id={id}
            type={inputType}
            aria-invalid={hasError}
            aria-describedby={describedBy}
            onKeyUp={(event) => {
              trackCapsLock(event)
              onKeyUp?.(event)
            }}
            onKeyDown={(event) => {
              trackCapsLock(event)
              onKeyDown?.(event)
            }}
            onBlur={(event) => {
              setCapsLock(false)
              onBlur?.(event)
            }}
            className={cn(
              'h-12 w-full rounded-xl border bg-white/5 text-base text-white placeholder:text-gray-500 transition-colors outline-none focus:ring-2 disabled:opacity-60 sm:text-sm',
              Icon ? 'pl-11' : 'pl-4',
              isPassword && revealable ? 'pr-20' : 'pr-11',
              hasError
                ? 'border-red-500/60 focus:ring-red-500/50'
                : showSuccess
                  ? 'border-primary-400/50 focus:ring-primary-400'
                  : 'focus:ring-primary-400 border-white/15 hover:border-white/25 focus:border-transparent',
              className
            )}
            {...props}
          />

          <div className="absolute inset-y-0 right-2 flex items-center gap-1">
            {hasError ? (
              <AlertCircle aria-hidden className="h-4 w-4 text-red-300" />
            ) : showSuccess ? (
              <CheckCircle2 aria-hidden className="text-primary-300 h-4 w-4" />
            ) : null}
            {isPassword && revealable && (
              <button
                type="button"
                onClick={() => setVisible((v) => !v)}
                aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
                aria-pressed={visible}
                tabIndex={-1}
                className="grid h-8 w-8 place-items-center rounded-lg text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                {visible ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            )}
          </div>
        </div>

        {capsLock && (
          <p className="flex items-center gap-1 text-xs text-yellow-200">
            <ArrowBigUp className="h-3.5 w-3.5" />
            Caps Lock está ativado
          </p>
        )}

        {hasError ? (
          <p
            id={`${id}-error`}
            role="alert"
            className="animate-fade-in text-xs text-red-300"
          >
            {error}
          </p>
        ) : helperText ? (
          <div id={`${id}-helper`} className="text-xs text-gray-500">
            {helperText}
          </div>
        ) : null}
      </div>
    )
  }
)

AuthField.displayName = 'AuthField'
