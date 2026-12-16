'use client'

import { updateProfileSchema } from '@/helpers/schemas'
import { cn } from '@/lib/utils'
import { type UserProfile as User } from '@/types'
import { Loader2, Lock, RotateCcw, Save } from 'lucide-react'
import { type FormEvent, type KeyboardEvent, useEffect, useState } from 'react'
import { z } from 'zod'

interface ProfileFormProps {
  user: User
  onSubmit: (name: string) => Promise<boolean>
  isUpdating: boolean
}

const NAME_MAX = 50

export function ProfileForm({ user, onSubmit, isUpdating }: ProfileFormProps) {
  const [name, setName] = useState(user.name)
  const [errors, setErrors] = useState<{ name?: string }>({})
  const [isSaving, setIsSaving] = useState(false)

  const hasChanges = name !== user.name
  const busy = isUpdating || isSaving

  // Follow the saved name (e.g. after a refresh) while nothing is being edited.
  useEffect(() => {
    if (!hasChanges) setName(user.name)
  }, [user.name])

  const handleNameChange = (value: string) => {
    setName(value)
    if (errors.name) setErrors({})
  }

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!hasChanges || busy) return
    setErrors({})

    try {
      updateProfileSchema.parse({ name })
    } catch (error) {
      if (error instanceof z.ZodError) {
        const formattedErrors: { name?: string } = {}
        error.issues.forEach((err) => {
          if (err.path[0] === 'name') formattedErrors.name = err.message
        })
        setErrors(formattedErrors)
        return
      }
    }

    setIsSaving(true)
    try {
      const success = await onSubmit(name.trim())
      if (success) setName(name.trim())
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancel = () => {
    setName(user.name)
    setErrors({})
  }

  /** Ctrl/⌘ + Enter saves. */
  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      handleSubmit()
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      className="space-y-5"
      noValidate
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label
              htmlFor="profile-name"
              className="text-sm font-semibold text-gray-200"
            >
              Nome
            </label>
            <span className="text-[11px] text-gray-500 tabular-nums">
              {name.length}/{NAME_MAX}
            </span>
          </div>
          <input
            id="profile-name"
            type="text"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Digite seu nome completo"
            maxLength={NAME_MAX}
            disabled={busy}
            autoComplete="name"
            aria-invalid={!!errors.name}
            aria-describedby="profile-name-help"
            className={cn(
              'h-12 w-full rounded-xl border bg-white/5 px-4 text-base text-white placeholder:text-gray-500 transition-colors outline-none focus:ring-2 disabled:opacity-60 sm:text-sm',
              errors.name
                ? 'border-red-500/60 focus:ring-red-500/60'
                : 'focus:ring-primary-400 border-white/15 hover:border-white/25 focus:border-transparent'
            )}
          />
          <p
            id="profile-name-help"
            className={cn(
              'mt-1.5 text-xs',
              errors.name ? 'text-red-300' : 'text-gray-500'
            )}
          >
            {errors.name || 'Exibido nas classificações e apostas.'}
          </p>
        </div>

        <div>
          <label
            htmlFor="profile-email"
            className="mb-2 block text-sm font-semibold text-gray-200"
          >
            E-mail
          </label>
          <div className="relative">
            <input
              id="profile-email"
              type="email"
              value={user.email}
              disabled
              readOnly
              className="h-12 w-full cursor-not-allowed rounded-xl border border-white/10 bg-black/30 pr-11 pl-4 text-base text-gray-400 sm:text-sm"
            />
            <Lock className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-gray-500" />
          </div>
          <p className="mt-1.5 text-xs text-gray-500">
            O e-mail não pode ser alterado.
          </p>
        </div>
      </div>

      {hasChanges && (
        <div className="animate-fade-in flex flex-col gap-3 rounded-2xl border border-yellow-300/20 bg-yellow-300/[0.05] p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="px-1 text-sm text-yellow-100">
            Você tem alterações não salvas.
            <span className="hidden text-xs text-gray-400 sm:inline">
              {' '}
              (Ctrl/⌘ + Enter para salvar)
            </span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCancel}
              disabled={busy}
              className="btn-ghost flex-1 rounded-xl border border-white/10 text-gray-200 hover:bg-white/10 sm:flex-none"
            >
              <RotateCcw className="h-4 w-4" />
              Descartar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary flex-[2] rounded-xl sm:flex-none"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Salvar mudanças
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </form>
  )
}
