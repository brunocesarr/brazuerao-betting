'use client'

import { cn } from '@/lib/utils'
import type { UserBetGroup } from '@/types/domain'
import { MAX_MERGED_GROUPS } from '@/utils/merged-leaderboard.utils'
import { Check, ChevronDown, Lock, Plus, Users, X } from 'lucide-react'
import { useState } from 'react'
import { groupDotClass } from './merged-ui'

interface MergedGroupPickerProps {
  /** Groups whose ranking the viewer can open in the season. */
  available: UserBetGroup[]
  selected: string[]
  onChange: (groupIds: string[]) => void
  loading: boolean
}

/**
 * Chips of the joined groups (tap × to take one out) and an expandable
 * checklist to add more. Big touch targets: this is used on phones.
 */
export default function MergedGroupPicker({
  available,
  selected,
  onChange,
  loading,
}: MergedGroupPickerProps) {
  const [open, setOpen] = useState(selected.length < 2)
  const nameOf = new Map(available.map((g) => [g.groupId, g.name]))
  const full = selected.length >= MAX_MERGED_GROUPS

  const toggle = (groupId: string) =>
    onChange(
      selected.includes(groupId)
        ? selected.filter((id) => id !== groupId)
        : [...selected, groupId]
    )

  return (
    <section
      aria-labelledby="merged-groups-title"
      className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5"
    >
      <h2
        id="merged-groups-title"
        className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wider text-gray-400 uppercase"
      >
        <Users className="text-primary-300 h-4 w-4" />
        Grupos juntos
        <span className="text-gray-500 normal-case">
          ({selected.length}/{MAX_MERGED_GROUPS})
        </span>
      </h2>

      {selected.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Grupos escolhidos">
          {selected.map((groupId, index) => (
            <li key={groupId}>
              <span className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-white/15 bg-white/5 py-1 pr-1 pl-3 text-sm text-white">
                <span
                  aria-hidden
                  className={cn(
                    'h-2.5 w-2.5 shrink-0 rounded-full',
                    groupDotClass(index)
                  )}
                />
                <span className="max-w-[12rem] truncate">
                  {nameOf.get(groupId) ?? 'Grupo'}
                </span>
                <button
                  type="button"
                  onClick={() => toggle(groupId)}
                  aria-label={`Tirar ${nameOf.get(groupId) ?? 'grupo'}`}
                  className="focus-visible:ring-primary-400 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:outline-none"
                >
                  <X className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-400">
          Escolha pelo menos dois grupos para ver um ranking único com todos os
          participantes.
        </p>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="merged-groups-list"
        className="focus-visible:ring-primary-400 mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-medium text-white transition-colors hover:border-white/25 focus-visible:ring-2 focus-visible:outline-none"
      >
        <span className="flex items-center gap-2">
          <Plus className="text-primary-300 h-4 w-4" />
          {open ? 'Fechar lista de grupos' : 'Adicionar ou tirar grupos'}
        </span>
        <ChevronDown
          className={cn('h-4 w-4 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div id="merged-groups-list" className="mt-2">
          {loading ? (
            <div className="space-y-2" aria-busy="true">
              <div className="h-12 animate-pulse rounded-xl bg-white/[0.04]" />
              <div className="h-12 animate-pulse rounded-xl bg-white/[0.04]" />
            </div>
          ) : available.length < 2 ? (
            <p className="rounded-xl bg-white/[0.03] p-3 text-sm text-gray-400">
              Você só tem acesso a{' '}
              {available.length === 1 ? 'um grupo' : 'nenhum grupo'} nesta
              temporada. Para juntar, é preciso ver o ranking de pelo menos dois
              (os seus ou grupos públicos).
            </p>
          ) : (
            <ul className="space-y-1.5">
              {available.map((group) => {
                const checked = selected.includes(group.groupId)
                const disabled = !checked && full
                return (
                  <li key={group.groupId}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      disabled={disabled}
                      onClick={() => toggle(group.groupId)}
                      className={cn(
                        'focus-visible:ring-primary-400 flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40',
                        checked
                          ? 'border-primary-400/50 bg-primary-500/10 text-white'
                          : 'border-white/10 bg-white/[0.02] text-gray-200 hover:border-white/20'
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border',
                          checked
                            ? 'border-primary-400 bg-primary-500 text-black'
                            : 'border-white/30'
                        )}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {group.name}
                      </span>
                      {group.isPrivate && (
                        <Lock
                          aria-label="Grupo privado"
                          className="h-3.5 w-3.5 shrink-0 text-gray-500"
                        />
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {full && (
            <p className="mt-2 text-xs text-gray-400">
              Limite de {MAX_MERGED_GROUPS} grupos por vez.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
