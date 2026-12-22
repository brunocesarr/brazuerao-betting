'use client'

import { useEffect, useId, useState } from 'react'
import { Button } from './Button'

interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  onConfirm: () => void
  onCancel: () => void
  variant?: 'danger' | 'warning' | 'info'
  /** The confirm button stays disabled until this text is typed. */
  requireText?: string
}

const normalize = (value: string) => value.trim().toLocaleLowerCase('pt-BR')

export default function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  onConfirm,
  onCancel,
  variant = 'info',
  requireText,
}: ConfirmDialogProps) {
  const inputId = useId()
  const [typed, setTyped] = useState('')
  // The provider remounts this dialog (key) on every open: `typed` starts empty.
  const canConfirm = !requireText || normalize(typed) === normalize(requireText)

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onCancel()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [isOpen, onCancel])

  useEffect(() => {
    if (!isOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [isOpen])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 transition-opacity"
        onClick={onCancel}
      />

      {/* Dialog */}
      <div className="flex min-h-full items-end justify-center p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:items-center sm:p-4">
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          className="relative w-full max-w-md transform overflow-hidden rounded-2xl bg-white shadow-xl transition-all"
        >
          <div className="bg-white px-4 py-5 sm:px-6">
            <div className="flex items-start gap-3 sm:gap-4">
              <div
                className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full sm:h-12 sm:w-12 ${
                  variant === 'danger'
                    ? 'bg-red-100'
                    : variant === 'warning'
                      ? 'bg-yellow-100'
                      : 'bg-blue-100'
                }`}
              >
                {variant === 'danger' && (
                  <svg
                    className="h-6 w-6 text-red-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="1.5"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                    />
                  </svg>
                )}
                {variant === 'warning' && (
                  <svg
                    className="h-6 w-6 text-yellow-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="1.5"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
                    />
                  </svg>
                )}
                {variant === 'info' && (
                  <svg
                    className="h-6 w-6 text-blue-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="1.5"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"
                    />
                  </svg>
                )}
              </div>

              <div className="min-w-0 text-left">
                <h3
                  id="confirm-dialog-title"
                  className="text-base font-semibold break-words text-gray-900 sm:text-lg"
                >
                  {title}
                </h3>
                <div className="mt-2 text-sm text-gray-500">{message}</div>
                {requireText && (
                  <div className="mt-3">
                    <label
                      htmlFor={inputId}
                      className="block text-xs font-medium text-gray-700"
                    >
                      Para confirmar, digite{' '}
                      <span className="font-semibold break-all text-gray-900">
                        {requireText}
                      </span>
                    </label>
                    <input
                      id={inputId}
                      type="text"
                      autoComplete="off"
                      autoFocus
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && canConfirm) onConfirm()
                      }}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-red-500 focus:ring-2 focus:ring-red-500/30 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mobile: botões empilhados e largos; desktop: lado a lado */}
          <div className="flex flex-col gap-2 bg-gray-50 px-4 py-4 sm:flex-row-reverse sm:gap-3 sm:px-6">
            <Button
              className="w-full sm:w-auto"
              type="button"
              variant={variant === 'danger' ? 'danger' : 'primary'}
              onClick={onConfirm}
              disabled={!canConfirm}
            >
              {confirmText}
            </Button>
            <Button
              className="w-full rounded-md ring-1 ring-gray-300 ring-inset hover:bg-gray-50 sm:w-auto"
              type="button"
              variant="ghost"
              onClick={onCancel}
            >
              {cancelText}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
