'use client'

import MergedGroupPicker from '@/components/leaderboard/merged/MergedGroupPicker'
import MergedRanking from '@/components/leaderboard/merged/MergedRanking'
import { mergedHref } from '@/components/leaderboard/merged/merged-ui'
import { LoadingState } from '@/components/shared/LoadingState'
import RetryError from '@/components/shared/RetryError'
import { useLeaderboard } from '@/lib/contexts/LeaderboardContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { APIError } from '@/lib/errors'
import {
  getLeaderboardGroups,
  getMergedLeaderboard,
} from '@/services/brazuerao.service'
import type { MergedLeaderboardAPIResponse } from '@/types/api'
import type { UserBetGroup } from '@/types/domain'
import { parseSeasonParam } from '@/utils/leaderboard-details.utils'
import {
  MAX_MERGED_GROUPS,
  MIN_MERGED_GROUPS,
  OWN_RULES,
  parseGroupIds,
} from '@/utils/merged-leaderboard.utils'
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  Info,
  Link2,
  Scale,
  TriangleAlert,
  Users,
} from 'lucide-react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useMemo, useState } from 'react'

const selectClass =
  'focus-visible:ring-primary-400 h-11 w-full appearance-none rounded-xl border border-white/15 bg-white/5 pr-10 pl-4 text-base text-white sm:text-sm transition-colors hover:border-white/25 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 [&>option]:bg-[#141414]'

const labelClass =
  'mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-gray-400 uppercase'

/**
 * Temporary merged ranking: the viewer picks two or more groups and sees one
 * classification with all their members. The whole view lives in the URL
 * (`?groups=a,b&season=YYYY&rules=…`): nothing is saved, the groups stay
 * separate, and the link can be shared with whoever can see those groups.
 *
 * useSearchParams() must sit under a <Suspense> boundary (static prerender).
 */
export default function MergedLeaderboardPage() {
  return (
    <Suspense fallback={<LoadingState message="Carregando ranking..." />}>
      <MergedLeaderboardContent />
    </Suspense>
  )
}

interface LoadedGroups {
  season: number
  ok: boolean
  groups: UserBetGroup[]
}

interface LoadedMerge {
  key: string
  data?: MergedLeaderboardAPIResponse
  error?: { message: string; status?: number }
}

function MergedLeaderboardContent() {
  const router = useRouter()
  const params = useSearchParams()
  const { data: session } = useSession()
  const viewerId = session?.user?.id ?? null
  const { seasons, selectedSeason } = useLeaderboard()
  const { isLoading: seasonLoading } = useSeason()

  const groupsParam = params.get('groups')
  const groupIds = useMemo(
    () => parseGroupIds(groupsParam).slice(0, MAX_MERGED_GROUPS),
    [groupsParam]
  )
  const seasonParam = parseSeasonParam(params.get('season'))
  const season = seasonParam ?? selectedSeason
  // Without ?season=, wait for the active season: the calendar-year fallback
  // could prune groups that only exist in the active season.
  const seasonKnown = seasonParam !== null || !seasonLoading
  const rules = params.get('rules') || OWN_RULES

  const go = (next: { groups?: string[]; season?: number; rules?: string }) =>
    router.replace(
      mergedHref({
        groups: next.groups ?? groupIds,
        season: next.season ?? season,
        rules: next.rules ?? rules,
      }),
      { scroll: false }
    )

  // Groups the viewer can open in the season (same list as the ranking page).
  const [available, setAvailable] = useState<LoadedGroups | null>(null)
  useEffect(() => {
    if (!seasonKnown) return
    let cancelled = false
    getLeaderboardGroups(season)
      .then((groups) => {
        if (!cancelled) setAvailable({ season, ok: true, groups })
      })
      .catch(() => {
        if (!cancelled) setAvailable({ season, ok: false, groups: [] })
      })
    return () => {
      cancelled = true
    }
  }, [season, seasonKnown])
  const availableNow = available?.season === season ? available : null

  // Drop groups that did not play this season or that the viewer cannot see
  // (e.g. after switching seasons, or an old shared link).
  useEffect(() => {
    if (!availableNow?.ok) return
    const ids = new Set(availableNow.groups.map((g) => g.groupId))
    const valid = groupIds.filter((id) => ids.has(id))
    if (valid.length !== groupIds.length) {
      const keepRules = rules === OWN_RULES || valid.includes(rules)
      router.replace(
        mergedHref({
          groups: valid,
          season,
          rules: keepRules ? rules : OWN_RULES,
        }),
        { scroll: false }
      )
    }
  }, [availableNow, groupIds, rules, season, router])

  const ready =
    availableNow !== null &&
    (!availableNow.ok ||
      groupIds.every((id) => availableNow.groups.some((g) => g.groupId === id)))
  const mergeKey =
    ready && groupIds.length >= MIN_MERGED_GROUPS
      ? `${groupIds.join(',')}|${season}|${rules}`
      : null

  const [merge, setMerge] = useState<LoadedMerge | null>(null)
  // Whether re-scoring is allowed, per groups + season (not per rules): the
  // rules selector keeps knowing it while a new answer loads.
  const [rescoreInfo, setRescoreInfo] = useState<{
    key: string
    canRescore: boolean
  } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!mergeKey) return
    let cancelled = false
    const [ids, year, rulesValue] = mergeKey.split('|')
    getMergedLeaderboard(ids.split(','), Number(year), rulesValue)
      .then((data) => {
        if (cancelled) return
        setMerge({ key: mergeKey, data })
        setRescoreInfo({ key: `${ids}|${year}`, canRescore: data.canRescore })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setMerge({
          key: mergeKey,
          error: {
            message:
              error instanceof Error
                ? error.message
                : 'Falha ao juntar os rankings dos grupos',
            status: error instanceof APIError ? error.statusCode : undefined,
          },
        })
      })
    return () => {
      cancelled = true
    }
  }, [mergeKey, attempt])

  const current = merge && merge.key === mergeKey ? merge : null
  const result = current?.data ?? null
  const loading = mergeKey !== null && current === null

  const canRescore =
    rescoreInfo?.key === `${groupIds.join(',')}|${season}`
      ? rescoreInfo.canRescore
      : null

  const nameOf = new Map(
    (availableNow?.groups ?? []).map((g) => [g.groupId, g.name])
  )
  const selectedGroups = groupIds.map((groupId) => ({
    groupId,
    name:
      result?.groups.find((g) => g.groupId === groupId)?.name ??
      nameOf.get(groupId) ??
      'Grupo',
  }))
  const rulesName = rules === OWN_RULES ? null : nameOf.get(rules)

  const myRows = result?.entries.filter(
    (e) => viewerId && e.userId === viewerId
  )

  const [copied, setCopied] = useState(false)
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-16 sm:pt-10">
      <div className="container mx-auto max-w-3xl space-y-5 px-3 sm:px-4">
        <Link
          href="/leaderboard"
          className="focus-visible:ring-primary-400 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm text-gray-300 transition-colors hover:text-white focus-visible:ring-2 focus-visible:outline-none"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao ranking
        </Link>

        <header className="from-primary-500/15 rounded-3xl border border-white/10 bg-gradient-to-br to-transparent p-5 sm:p-6">
          <p className="text-primary-300 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] uppercase">
            <Users className="h-4 w-4" />
            Grupos juntos · Temporada {season}
          </p>
          <h1 className="mt-2 text-2xl font-extrabold text-white sm:text-3xl">
            Ranking com grupos juntos
          </h1>
          <p className="mt-2 text-sm text-gray-300">
            Uma visualização temporária: nada é salvo e cada grupo continua com
            o próprio ranking. Cada aposta aparece numa linha, com o nome do
            grupo; quem está em dois grupos aparece duas vezes.
          </p>
          {groupIds.length >= MIN_MERGED_GROUPS && (
            <button
              type="button"
              onClick={copyLink}
              className="focus-visible:ring-primary-400 mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-medium text-white transition-colors hover:border-white/25 focus-visible:ring-2 focus-visible:outline-none sm:w-auto"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-300" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              {copied ? 'Link copiado' : 'Copiar link desta visualização'}
            </button>
          )}
        </header>

        <MergedGroupPicker
          available={availableNow?.groups ?? []}
          selected={groupIds}
          onChange={(groups) => {
            const keepRules = rules === OWN_RULES || groups.includes(rules)
            go({ groups, rules: keepRules ? rules : OWN_RULES })
          }}
          loading={availableNow === null}
        />

        <section
          aria-label="Opções do ranking"
          className="grid gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-2 sm:p-5"
        >
          {seasons.length > 1 && (
            <div>
              <label htmlFor="merged-season" className={labelClass}>
                <CalendarDays className="text-primary-300 h-4 w-4" />
                Temporada
              </label>
              <div className="relative">
                <select
                  id="merged-season"
                  className={selectClass}
                  value={season}
                  onChange={(e) => go({ season: Number(e.target.value) })}
                >
                  {seasons.map((s) => (
                    <option key={s.year} value={s.year}>
                      {s.year}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
          )}

          <div className={seasons.length > 1 ? '' : 'sm:col-span-2'}>
            <label htmlFor="merged-rules" className={labelClass}>
              <Scale className="text-primary-300 h-4 w-4" />
              Pontuação
            </label>
            <div className="relative">
              <select
                id="merged-rules"
                className={selectClass}
                value={rules}
                disabled={groupIds.length < MIN_MERGED_GROUPS}
                onChange={(e) => go({ rules: e.target.value })}
              >
                <option value={OWN_RULES}>Pontos de cada grupo</option>
                {selectedGroups.map((group) => (
                  <option
                    key={group.groupId}
                    value={group.groupId}
                    disabled={canRescore === false && rules !== group.groupId}
                  >
                    Regras de {group.name} para todos
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
            <p className="mt-2 text-xs text-gray-400">
              {rules === OWN_RULES
                ? 'Cada aposta mantém os pontos que tem no próprio grupo.'
                : `Todas as apostas recontadas com as regras de ${rulesName ?? 'um grupo'} (sem bônus e kamikaze).`}
              {canRescore === false &&
                ' Usar as regras de um grupo para todos fica disponível depois do prazo de apostas de todos os grupos.'}
            </p>
          </div>
        </section>

        {result && !result.comparable && (
          <div
            role="status"
            className="flex gap-3 rounded-2xl border border-yellow-300/30 bg-yellow-300/[0.07] p-4 text-sm text-yellow-100"
          >
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-yellow-300" />
            <p>
              <strong>Os grupos contam pontos de jeitos diferentes</strong>{' '}
              (regras, regras extras ou bolão já encerrado em algum deles),
              então os totais não são diretamente comparáveis e empates dividem
              a posição.
              {result.canRescore &&
                ' Para comparar com a mesma régua, escolha em "Pontuação" as regras de um dos grupos.'}
            </p>
          </div>
        )}

        {result && result.rulesGroupId && (
          <div
            role="status"
            className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-gray-300"
          >
            <Info className="text-primary-300 mt-0.5 h-5 w-5 shrink-0" />
            <p>
              Pontos simulados com as regras de{' '}
              <strong className="text-white">{rulesName}</strong>. Ao tocar numa
              aposta, os detalhes mostram a pontuação oficial do grupo dela.
            </p>
          </div>
        )}

        {myRows && myRows.length > 0 && (
          <div className="border-primary-400/30 bg-primary-500/[0.07] rounded-2xl border p-4 text-sm text-white">
            <span className="text-primary-300 font-semibold">Você: </span>
            {myRows
              .map((row) => `${row.position}º (${row.groupName})`)
              .join(' · ')}{' '}
            <span className="text-gray-400">
              de {result?.entries.length} apostas
            </span>
          </div>
        )}

        {groupIds.length < MIN_MERGED_GROUPS ? null : current?.error ? (
          current.error.status === 409 ? (
            <div
              role="alert"
              className="space-y-3 rounded-2xl border border-yellow-300/30 bg-yellow-300/[0.07] p-4 text-sm text-yellow-100"
            >
              <p>{current.error.message}.</p>
              <button
                type="button"
                onClick={() => go({ rules: OWN_RULES })}
                className="btn-primary min-h-11 w-full rounded-xl px-5 sm:w-auto"
              >
                Usar os pontos de cada grupo
              </button>
            </div>
          ) : (
            <RetryError
              title="Não foi possível juntar os rankings"
              message={current.error.message}
              onRetry={() => setAttempt((n) => n + 1)}
            />
          )
        ) : loading || !result ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 animate-pulse rounded-2xl bg-white/[0.04]"
              />
            ))}
          </div>
        ) : (
          <MergedRanking
            entries={result.entries}
            groups={selectedGroups}
            viewerId={viewerId}
            season={season}
          />
        )}
      </div>
    </div>
  )
}
