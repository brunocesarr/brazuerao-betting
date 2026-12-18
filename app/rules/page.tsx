'use client'

import RuleCard from '@/components/rules/RuleCard'
import RulesFilters from '@/components/rules/RulesFilters'
import TableZonesPreview from '@/components/rules/TableZonesPreview'
import {
  DEFAULT_TABLE_SIZE,
  type DisplayRule,
  toDisplayRules,
} from '@/components/rules/rules.utils'
import { LoadingState } from '@/components/shared/LoadingState'
import {
  getActiveSeason,
  getAllBetRules,
  getLeaderboardGroupRules,
  getLeaderboardGroups,
  getSeasons,
} from '@/services/brazuerao.service'
import { getGroupSpecialPicks } from '@/services/special-pick.service'
import type { SeasonSummaryAPIResponse } from '@/types/api'
import type { GroupSpecialPicks, UserBetGroup } from '@/types/domain'
import {
  AlertTriangle,
  BookOpen,
  Gift,
  Heart,
  Info,
  ListOrdered,
  Medal,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useMemo, useState } from 'react'

/**
 * useSearchParams() must sit under a <Suspense> boundary, otherwise the
 * static prerender of this route fails at build time.
 */
export default function RulesPage() {
  return (
    <Suspense fallback={<LoadingState message="Carregando regras..." />}>
      <RulesContent />
    </Suspense>
  )
}

const parseYear = (value: string | null) => {
  const year = value ? Number.parseInt(value, 10) : NaN
  return Number.isInteger(year) && year > 0 ? year : null
}

function RulesContent() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [seasons, setSeasons] = useState<SeasonSummaryAPIResponse[]>([])
  const [season, setSeason] = useState<number | null>(
    parseYear(searchParams.get('season'))
  )
  const [groups, setGroups] = useState<UserBetGroup[]>([])
  const [groupsLoaded, setGroupsLoaded] = useState(false)
  const [groupId, setGroupId] = useState<string>(
    searchParams.get('groupId') ?? ''
  )
  const [rules, setRules] = useState<DisplayRule[]>([])
  const [isLoadingRules, setIsLoadingRules] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /** Extra rules the selected group turned on that season (null = unknown). */
  const [extras, setExtras] = useState<GroupSpecialPicks | null>(null)

  // Seasons + default season (the active one) on first load.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [list, active] = await Promise.allSettled([
        getSeasons(),
        getActiveSeason(),
      ])
      if (cancelled) return

      const seasonList = list.status === 'fulfilled' ? list.value : []
      setSeasons(seasonList)

      setSeason(
        (current) =>
          current ??
          (active.status === 'fulfilled' ? active.value?.year : undefined) ??
          seasonList[0]?.year ??
          new Date().getFullYear()
      )
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Groups that took part in the selected season.
  useEffect(() => {
    if (!season) return
    let cancelled = false
    setGroupsLoaded(false)

    getLeaderboardGroups(season)
      .then((list) => {
        if (!cancelled) setGroups(Array.isArray(list) ? list : [])
      })
      .catch(() => {
        if (!cancelled) setGroups([])
      })
      .finally(() => {
        if (!cancelled) setGroupsLoaded(true)
      })

    return () => {
      cancelled = true
    }
  }, [season])

  // A group that did not play this season falls back to the default rules.
  useEffect(() => {
    if (groupsLoaded && groupId && !groups.some((g) => g.groupId === groupId)) {
      setGroupId('')
    }
  }, [groupsLoaded, groups, groupId])

  // Rules: group snapshot of the season, or the site's default rules.
  useEffect(() => {
    if (!season) return
    let cancelled = false
    setIsLoadingRules(true)
    setError(null)

    const load = async () => {
      if (groupId) {
        return toDisplayRules(await getLeaderboardGroupRules(groupId, season))
      }
      const all = await getAllBetRules()
      const defaults = all.filter(
        (rule) => rule.isDefault && rule.isActive !== false
      )
      return toDisplayRules(defaults.length > 0 ? defaults : all)
    }

    load()
      .then((list) => {
        if (!cancelled) setRules(list)
      })
      .catch((err) => {
        console.error('Erro ao buscar regras:', err)
        if (!cancelled) {
          setRules([])
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar as regras.'
          )
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingRules(false)
      })

    return () => {
      cancelled = true
    }
  }, [season, groupId])

  // Whether the group runs the extra rules that season (members only).
  useEffect(() => {
    setExtras(null)
    if (!groupId || !season) return
    let cancelled = false
    getGroupSpecialPicks(groupId, season)
      .then((data) => {
        if (!cancelled) setExtras(data)
      })
      .catch(() => {
        if (!cancelled) setExtras(null)
      })
    return () => {
      cancelled = true
    }
  }, [groupId, season])

  // Keep the URL shareable: /rules?season=2026&groupId=...
  useEffect(() => {
    if (!season) return
    const params = new URLSearchParams()
    params.set('season', String(season))
    if (groupId) params.set('groupId', groupId)
    const next = `${pathname}?${params.toString()}`
    if (next !== `${pathname}?${searchParams.toString()}`) {
      router.replace(next, { scroll: false })
    }
  }, [season, groupId])

  const selectedGroup = useMemo(
    () => groups.find((group) => group.groupId === groupId) ?? null,
    [groups, groupId]
  )
  const seasonInfo = seasons.find((s) => s.year === season)
  /** Highest rule value + 1: what the extra rules pay or cost. */
  const automaticPoints = Math.max(0, ...rules.map((rule) => rule.points)) + 1
  // The group's own numbers when known (members), else the defaults.
  const bonusPoints = extras?.config.bonusPoints ?? automaticPoints
  const kamikazeMultiplier = extras?.config.kamikazeMultiplier ?? 3
  const kamikazePenalty = extras?.config.kamikazePenalty ?? automaticPoints
  const maxChampionPoints = rules
    .filter((rule) => rule.ruleType === 'EXACT_CHAMPION')
    .reduce((sum, rule) => sum + rule.points, 0)

  const handleSeasonChange = (year: number) => setSeason(year)
  const handleGroupChange = (id: string) => setGroupId(id)

  return (
    <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-16 sm:pt-10">
      <div className="container mx-auto max-w-6xl space-y-6 px-3 sm:px-4">
        {/* Hero */}
        <header className="border-primary-500/20 from-primary-800 relative overflow-hidden rounded-3xl border bg-gradient-to-br via-[#0f1c1d] to-[#161616] p-4 shadow-2xl sm:p-8">
          <div
            aria-hidden
            className="bg-primary-500/20 pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-purple-600/10 blur-3xl"
          />

          <div className="relative min-w-0">
            <p className="text-primary-300 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold tracking-[0.16em] uppercase sm:text-xs sm:tracking-[0.2em]">
              <BookOpen className="h-4 w-4 shrink-0" />
              Regulamento{season ? ` · Temporada ${season}` : ''}
            </p>
            <h1 className="mt-2 text-2xl font-black tracking-tight break-words text-white min-[360px]:text-3xl sm:text-4xl">
              {selectedGroup
                ? `Regras do ${selectedGroup.name}`
                : 'Regras do Brazuerão'}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-gray-300 sm:text-base">
              {selectedGroup
                ? `Pontuação usada por este grupo em ${season}. Cada grupo escolhe suas regras, e elas ficam registradas por temporada.`
                : 'Regras padrão do site. Cada grupo pode escolher as próprias regras, e elas podem mudar de um ano para outro.'}
            </p>

            <dl className="mt-5 grid grid-cols-2 gap-2 sm:mt-6 sm:grid-cols-4 sm:gap-3">
              <Stat label="Temporada" value={season ? String(season) : '—'} />
              <Stat
                label="Origem"
                value={selectedGroup ? 'Regras do grupo' : 'Padrão do site'}
              />
              <Stat
                label="Regras"
                value={isLoadingRules ? '…' : String(rules.length)}
              />
              <Stat
                label="Campeão vale"
                value={
                  isLoadingRules
                    ? '…'
                    : maxChampionPoints > 0
                      ? `${maxChampionPoints} pts`
                      : '—'
                }
              />
            </dl>
          </div>
        </header>

        {/* Filters */}
        <RulesFilters
          seasons={seasons}
          season={season}
          groups={groups}
          groupId={groupId}
          isLoadingGroups={!groupsLoaded}
          onSeasonChange={handleSeasonChange}
          onGroupChange={handleGroupChange}
        />

        {seasonInfo?.status === 'UPCOMING' && (
          <Notice icon={Info} tone="info">
            A temporada {season} ainda não começou. As regras podem ser
            ajustadas pelos grupos até o prazo de apostas.
          </Notice>
        )}

        {error && (
          <Notice icon={AlertTriangle} tone="danger">
            {error}
          </Notice>
        )}

        {/*
          grid-cols-1 = repeat(1, minmax(0, 1fr)): sem isso, a coluna implícita
          é "auto" e cresce até o conteúdo mais largo (textos com truncate),
          estourando a largura da tela no mobile.
        */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <main className="min-w-0 space-y-6">
            {/* Scoring */}
            <Section
              icon={Trophy}
              title="Sistema de pontuação"
              subtitle="As regras são avaliadas nesta ordem."
            >
              {isLoadingRules ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-36 animate-pulse rounded-2xl bg-white/5"
                    />
                  ))}
                </div>
              ) : rules.length > 0 ? (
                <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {rules.map((rule, index) => (
                    <RuleCard
                      key={rule.id}
                      rule={rule}
                      order={index + 1}
                      tableSize={DEFAULT_TABLE_SIZE}
                    />
                  ))}
                </ol>
              ) : (
                !error && (
                  <p className="text-sm text-gray-400">
                    Nenhuma regra cadastrada para esta seleção.
                  </p>
                )
              )}
            </Section>

            {/* Table map */}
            {!isLoadingRules && rules.length > 0 && (
              <Section
                icon={Medal}
                title="Mapa da tabela"
                subtitle="Posições que valem pontos em cada regra."
              >
                <TableZonesPreview
                  rules={rules}
                  tableSize={DEFAULT_TABLE_SIZE}
                />
              </Section>
            )}

            {/* Extra rules */}
            <Section
              icon={Heart}
              title="Regras extras"
              subtitle="Opcionais: cada grupo liga ou desliga por temporada, até o prazo das apostas."
            >
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    icon: Heart,
                    title: 'Bônus: time do coração',
                    enabled: extras?.flags.bonus,
                    text: `Escolha seu time do coração e a posição final dele. Acertou: +${bonusPoints} pontos. O grupo pode contestar a escolha e os administradores podem negá-la (vale 0).`,
                  },
                  {
                    icon: Zap,
                    title: 'Kamikaze',
                    enabled: extras?.flags.kamikaze,
                    text: `Opcional para cada apostador: escolha um time e a posição final. Acertou: a pontuação dessa posição vale ${kamikazeMultiplier}× (por exemplo, o campeão rende +${(kamikazeMultiplier - 1) * maxChampionPoints} além dos ${maxChampionPoints} normais). Errou: perde ${kamikazePenalty} pontos.`,
                  },
                ].map(({ icon: Icon, title, enabled, text }) => (
                  <li
                    key={title}
                    className="min-w-0 rounded-2xl border border-white/10 bg-black/20 p-4"
                  >
                    <p className="flex items-center justify-between gap-2 font-semibold text-white">
                      <span className="flex min-w-0 items-center gap-2">
                        <Icon className="text-primary-300 h-4 w-4 shrink-0" />
                        {title}
                      </span>
                      {enabled !== undefined && (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            enabled
                              ? 'bg-primary-500/15 text-primary-200'
                              : 'bg-white/5 text-gray-400'
                          }`}
                        >
                          {enabled ? 'Ativa neste grupo' : 'Desativada'}
                        </span>
                      )}
                    </p>
                    <p className="mt-2 text-sm break-words text-gray-400">
                      {text}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-gray-500">
                São somadas à pontuação normal e independem da sua
                classificação. Durante a temporada aparecem como projeção; os
                pontos entram no total quando a temporada é encerrada, então a
                classificação final pode mudar.
              </p>
            </Section>

            {/* How it works */}
            <Section
              icon={Swords}
              title="Como a pontuação funciona"
              subtitle="Do palpite ao ranking do grupo."
            >
              <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    title: 'Monte sua tabela',
                    text: 'Ordene os 20 times do campeão ao último colocado antes do prazo do grupo.',
                  },
                  {
                    title: 'Regras em ordem',
                    text: 'Cada regra é avaliada na ordem acima. Um time que já pontuou não pontua de novo, exceto nas regras acumulativas.',
                  },
                  {
                    title: 'Ranking ao vivo',
                    text: 'A pontuação é atualizada a cada rodada e congela quando o Brasileirão termina.',
                  },
                ].map((step, index) => (
                  <li
                    key={step.title}
                    className="min-w-0 rounded-2xl border border-white/10 bg-black/20 p-4"
                  >
                    <span className="bg-primary-500/15 text-primary-200 grid h-8 w-8 place-items-center rounded-lg text-sm font-black">
                      {index + 1}
                    </span>
                    <p className="mt-3 font-semibold break-words text-white">
                      {step.title}
                    </p>
                    <p className="mt-1 text-sm break-words text-gray-400">
                      {step.text}
                    </p>
                  </li>
                ))}
              </ol>
            </Section>
          </main>

          <aside className="min-w-0 space-y-6 lg:sticky lg:top-24">
            {/* Group challenge */}
            {selectedGroup?.challenge && (
              <div className="relative overflow-hidden rounded-3xl border border-yellow-400/30 bg-gradient-to-br from-yellow-400/[0.12] via-[#1b1a14] to-[#141414] p-4 sm:p-5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] text-yellow-300 uppercase">
                  <Gift className="h-3.5 w-3.5" />
                  Desafio do grupo
                </p>
                <p className="mt-3 text-sm break-words whitespace-pre-line text-gray-100">
                  {selectedGroup.challenge}
                </p>
              </div>
            )}

            {/* Tiebreak */}
            <Section icon={ListOrdered} title="Critérios de desempate" compact>
              <ol className="space-y-2">
                {['Número de pontos', ...rules.map((r) => r.description)].map(
                  (item, index) => (
                    <li
                      key={`${item}-${index}`}
                      className="flex items-start gap-3 text-sm text-gray-200"
                    >
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/10 text-xs font-bold text-white tabular-nums">
                        {index + 1}
                      </span>
                      <span className="min-w-0 pt-0.5 break-words">{item}</span>
                    </li>
                  )
                )}
              </ol>
            </Section>

            {/* Prizes */}
            <Section icon={Gift} title="Prendas" compact>
              <ul className="space-y-2 text-sm text-gray-200">
                <li className="font-semibold text-white">
                  A prenda é prenda! Deve ser paga.
                </li>
                <li>O grupo define as prendas a serem aplicadas.</li>
                <li>O grupo define quando as prendas são aplicadas.</li>
              </ul>
              <p className="mt-4 text-xs text-gray-500">
                Podem ser revistas e alteradas até a data limite da aposta.
              </p>
            </Section>

            {/* General format */}
            <Section icon={Info} title="Formato geral" compact>
              <p className="text-sm text-gray-300">
                O Brasileirão tem 20 equipes em pontos corridos, ida e volta (38
                partidas por equipe). A pontuação é atualizada a cada jogo e o
                Brazuerão termina junto com o Brasileirão.
              </p>
            </Section>

            <Link
              href="/betting"
              className="btn-primary w-full rounded-xl py-3 text-center"
            >
              Montar minha classificação
            </Link>
          </aside>
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
      <dt className="truncate text-[11px] tracking-wider text-gray-400 uppercase">
        {label}
      </dt>
      <dd className="truncate text-sm font-semibold text-white" title={value}>
        {value}
      </dd>
    </div>
  )
}

function Section({
  icon: Icon,
  title,
  subtitle,
  compact = false,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  subtitle?: string
  compact?: boolean
  children: React.ReactNode
}) {
  return (
    <section
      className={`min-w-0 rounded-3xl border border-white/10 bg-[#141414] shadow-xl ${
        compact ? 'p-4 sm:p-5' : 'p-4 sm:p-6'
      }`}
    >
      <div className="mb-4 flex items-start gap-3">
        <span className="bg-primary-500/15 text-primary-300 grid h-9 w-9 shrink-0 place-items-center rounded-xl">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold break-words text-white sm:text-lg">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs break-words text-gray-400">{subtitle}</p>
          )}
        </div>
      </div>
      {children}
    </section>
  )
}

function Notice({
  icon: Icon,
  tone,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  tone: 'info' | 'danger'
  children: React.ReactNode
}) {
  return (
    <div
      role="status"
      className={`flex gap-3 rounded-2xl border p-4 text-sm ${
        tone === 'danger'
          ? 'border-red-500/30 bg-red-500/[0.07] text-red-100'
          : 'border-primary-300/30 bg-primary-300/[0.07] text-primary-50'
      }`}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" />
      <p className="min-w-0 break-words">{children}</p>
    </div>
  )
}
