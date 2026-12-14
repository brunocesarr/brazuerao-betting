'use client'

import {
  DEFAULT_TABLE_SIZE,
  formatRange,
  getRuleMeta,
  sanitizeRanges,
  toDisplayRules,
  type DisplayRule,
} from '@/components/rules/rules.utils'
import { cn } from '@/lib/utils'
import { getLeaderboardGroupRules } from '@/services/brazuerao.service'
import { ArrowRight, BookOpen } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface GroupRulesPreviewProps {
  groupId: string
  seasonYear: number
}

/** Rules this group uses in the given season (they can change every year). */
export default function GroupRulesPreview({
  groupId,
  seasonYear,
}: GroupRulesPreviewProps) {
  const [rules, setRules] = useState<DisplayRule[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setRules(null)
    setFailed(false)

    getLeaderboardGroupRules(groupId, seasonYear)
      .then((list) => {
        if (!cancelled) setRules(toDisplayRules(list))
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })

    return () => {
      cancelled = true
    }
  }, [groupId, seasonYear])

  return (
    <div className="min-w-0 rounded-2xl border border-white/10 bg-black/20 p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-primary-300 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] uppercase">
          <BookOpen className="h-3.5 w-3.5 shrink-0" />
          Regras em {seasonYear}
        </p>
        <Link
          href={`/rules?season=${seasonYear}&groupId=${encodeURIComponent(groupId)}`}
          className="text-primary-200 hover:text-primary-100 inline-flex items-center gap-1 text-xs font-semibold"
        >
          Ver detalhes
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {failed ? (
        <p className="text-sm text-gray-400">
          Não foi possível carregar as regras deste grupo.
        </p>
      ) : rules === null ? (
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-8 w-full max-w-40 animate-pulse rounded-lg bg-white/5"
            />
          ))}
        </div>
      ) : rules.length === 0 ? (
        <p className="text-sm text-gray-400">Nenhuma regra configurada.</p>
      ) : (
        <ul className="flex min-w-0 flex-wrap gap-2">
          {rules.map((rule) => {
            const meta = getRuleMeta(rule.ruleType)
            const Icon = meta.icon
            const ranges = sanitizeRanges(rule.ranges, DEFAULT_TABLE_SIZE)
            return (
              <li
                key={rule.id}
                className={cn(
                  'inline-flex max-w-full min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs',
                  meta.accent
                )}
                title={rule.description}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 truncate font-medium sm:max-w-[14rem]">
                  {rule.description}
                  {ranges.length > 0 &&
                    ` (${ranges.map(formatRange).join(', ')})`}
                </span>
                <span className="shrink-0 rounded bg-black/30 px-1.5 py-0.5 font-bold text-white tabular-nums">
                  +{rule.points}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
