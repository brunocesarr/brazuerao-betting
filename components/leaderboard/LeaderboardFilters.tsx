'use client'

import { cn } from '@/lib/utils'
import type { SeasonSummaryAPIResponse } from '@/types/api'
import type { UserBetGroup } from '@/types/domain'
import {
  CalendarDays,
  ChevronDown,
  RefreshCcw,
  Search,
  Users,
  X,
} from 'lucide-react'

const STATUS_LABEL: Record<SeasonSummaryAPIResponse['status'], string> = {
  UPCOMING: 'em breve',
  OPEN: 'apostas abertas',
  LOCKED: 'em andamento',
  FINISHED: 'encerrada',
}

const selectClass =
  'focus-visible:ring-primary-400 h-11 w-full appearance-none rounded-xl border border-white/15 bg-white/5 pr-10 pl-4 text-base text-white sm:text-sm transition-colors hover:border-white/25 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 [&>option]:bg-[#141414]'

const labelClass =
  'mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-gray-400 uppercase'

interface LeaderboardFiltersProps {
  seasons: SeasonSummaryAPIResponse[]
  season: number
  onSeasonChange: (year: number) => void
  groups: UserBetGroup[]
  groupId: string
  onGroupChange: (groupId: string) => void
  query: string
  onQueryChange: (query: string) => void
  showSearch: boolean
  canRefresh: boolean
  refreshing: boolean
  onRefresh: () => void
}

export default function LeaderboardFilters({
  seasons,
  season,
  onSeasonChange,
  groups,
  groupId,
  onGroupChange,
  query,
  onQueryChange,
  showSearch,
  canRefresh,
  refreshing,
  onRefresh,
}: LeaderboardFiltersProps) {
  const showSeasons = seasons.length > 1
  const showGroups = groups.length > 1

  if (!showSeasons && !showGroups && !showSearch && !canRefresh) return null

  return (
    <section
      aria-label="Filtros do ranking"
      className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 md:flex-row md:items-end"
    >
      {showSeasons && (
        <div className="md:w-56">
          <label htmlFor="lb-season" className={labelClass}>
            <CalendarDays className="text-primary-300 h-4 w-4" />
            Temporada
          </label>
          <div className="relative">
            <select
              id="lb-season"
              className={selectClass}
              value={season}
              onChange={(e) => onSeasonChange(Number(e.target.value))}
            >
              {seasons.map((s) => (
                <option key={s.year} value={s.year}>
                  {s.year} · {STATUS_LABEL[s.status]}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
          </div>
        </div>
      )}

      {showGroups && (
        <div className="min-w-0 flex-1">
          <label htmlFor="lb-group" className={labelClass}>
            <Users className="text-primary-300 h-4 w-4" />
            Grupo
          </label>
          <div className="relative">
            <select
              id="lb-group"
              className={selectClass}
              value={groupId}
              onChange={(e) => onGroupChange(e.target.value)}
            >
              {groups.map((group) => (
                <option key={group.groupId} value={group.groupId}>
                  {group.name}
                  {group.isPrivate ? ' 🔒' : ''}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
          </div>
        </div>
      )}

      {showSearch && (
        <div className="min-w-0 flex-1">
          <label htmlFor="lb-search" className={labelClass}>
            <Search className="text-primary-300 h-4 w-4" />
            Jogador
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <input
              id="lb-search"
              type="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Buscar pelo nome"
              className="focus:ring-primary-400 h-11 w-full rounded-xl border border-white/15 bg-white/5 pr-10 pl-10 text-base text-white placeholder:text-gray-500 outline-none hover:border-white/25 focus:border-transparent focus:ring-2 sm:text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-gray-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {canRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          title="Atualizar com a tabela mais recente"
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-semibold text-gray-200 transition-colors hover:bg-white/10 disabled:opacity-60 md:ml-auto"
        >
          <RefreshCcw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
          {refreshing ? 'Atualizando...' : 'Atualizar'}
        </button>
      )}
    </section>
  )
}
