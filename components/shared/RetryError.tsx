'use client'

import { AlertTriangle, RefreshCw } from 'lucide-react'

interface RetryErrorProps {
  title?: string
  message?: string
  onRetry: () => void
}

/** Inline error state with a retry button (load failures). */
export default function RetryError({
  title = 'Não foi possível carregar',
  message = 'Verifique sua conexão e tente novamente.',
  onRetry,
}: RetryErrorProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-2xl border border-red-400/30 bg-red-500/[0.07] p-6 text-center"
    >
      <AlertTriangle className="h-7 w-7 text-red-300" />
      <div>
        <p className="font-semibold text-white">{title}</p>
        <p className="mt-1 text-sm text-gray-300">{message}</p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="btn-primary min-h-11 rounded-xl px-5"
      >
        <RefreshCw className="h-4 w-4" />
        Tentar novamente
      </button>
    </div>
  )
}
