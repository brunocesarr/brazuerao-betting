'use client'

import type { SeasonSummaryAPIResponse } from '@/types/api'
import type { UserBetGroup } from '@/types/domain'
import { CalendarDays, ChevronDown, Users } from 'lucide-react'

const SEASON_STATUS_LABEL: Record<string, string> = {
  UPCOMING: 'em breve',
  OPEN: 'apostas abertas',
  LOCKED: 'em andamento',
  FINISHED: 'encerrada',
}

interface RulesFiltersProps {
  seasons: SeasonSummaryAPIResponse[]
  season: number | null
  groups: UserBetGroup[]
  groupId: string
  isLoadingGroups: boolean
  onSeasonChange: (year: number) => void
  onGroupChange: (groupId: string) => void
}

// text-base no mobile: evita o zoom automático do iOS ao focar o select.
const selectClass =
  'focus-visible:ring-primary-400 h-11 w-full min-w-0 appearance-none truncate rounded-xl border border-white/15 bg-white/5 pr-10 pl-4 text-base text-white transition-colors hover:border-white/25 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm [&>option]:bg-[#141414]'

/** Native selects: best UX on mobile (system picker) and accessible by default. */
export default function RulesFilters({
  seasons,
  season,
  groups,
  groupId,
  isLoadingGroups,
  onSeasonChange,
  onGroupChange,
}: RulesFiltersProps) {
  const seasonOptions =
    seasons.length > 0
      ? seasons
      : season
        ? [{ year: season, status: undefined }]
        : []

  return (
    <section
      aria-label="Filtrar regras"
      className="grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-[200px_minmax(0,1fr)] sm:p-5"
    >
      <div className="min-w-0">
        <label
          htmlFor="rules-season"
          className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-gray-400 uppercase"
        >
          <CalendarDays className="text-primary-300 h-4 w-4 shrink-0" />
          Temporada
        </label>
        <div className="relative">
          <select
            id="rules-season"
            className={selectClass}
            value={season ?? ''}
            onChange={(e) => onSeasonChange(Number(e.target.value))}
            disabled={seasonOptions.length === 0}
          >
            {seasonOptions.map((s) => (
              <option key={s.year} value={s.year}>
                {s.year}
                {s.status && SEASON_STATUS_LABEL[s.status]
                  ? ` · ${SEASON_STATUS_LABEL[s.status]}`
                  : ''}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
        </div>
      </div>

      <div className="min-w-0">
        <label
          htmlFor="rules-group"
          className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-gray-400 uppercase"
        >
          <Users className="text-primary-300 h-4 w-4 shrink-0" />
          Grupo
        </label>
        <div className="relative">
          <select
            id="rules-group"
            className={selectClass}
            value={groupId}
            onChange={(e) => onGroupChange(e.target.value)}
            disabled={isLoadingGroups}
          >
            <option value="">Regras padrão do site</option>
            {[...groups]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((group) => (
                <option key={group.groupId} value={group.groupId}>
                  {group.name}
                  {group.isPrivate ? ' 🔒' : ''}
                </option>
              ))}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
        </div>
        <p className="mt-1.5 text-xs break-words text-gray-500">
          {isLoadingGroups
            ? 'Carregando grupos da temporada...'
            : groups.length > 0
              ? `${groups.length} ${groups.length === 1 ? 'grupo disputou' : 'grupos disputaram'} esta temporada (públicos e os seus).`
              : 'Nenhum grupo visível nesta temporada.'}
        </p>
      </div>
    </section>
  )
}
