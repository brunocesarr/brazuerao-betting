import {
  type DisplayRule,
  explainRule,
  formatPoints,
  formatRange,
  getRuleMeta,
  sanitizeRanges,
} from '@/components/rules/rules.utils'
import { cn } from '@/lib/utils'
import { Repeat } from 'lucide-react'

interface RuleCardProps {
  rule: DisplayRule
  order: number
  tableSize: number
}

export default function RuleCard({ rule, order, tableSize }: RuleCardProps) {
  const meta = getRuleMeta(rule.ruleType)
  const Icon = meta.icon
  const ranges = sanitizeRanges(rule.ranges, tableSize)

  return (
    <li className="group hover:border-primary-400/30 relative flex min-w-0 flex-col rounded-2xl border border-white/10 bg-black/20 p-3.5 transition-colors sm:p-4">
      <div className="flex items-start justify-between gap-3">
        {/* min-w-0 + flex-1: o título encolhe e quebra em vez de empurrar o card */}
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            className={cn(
              'grid h-10 w-10 shrink-0 place-items-center rounded-xl border',
              meta.accent
            )}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-semibold tracking-wider text-gray-500 uppercase">
              {order}ª · {meta.label}
            </p>
            <h3 className="text-[15px] leading-snug font-semibold break-words text-white sm:text-base">
              {rule.description}
            </h3>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="text-primary-200 text-xl leading-none font-black tabular-nums sm:text-2xl">
            {rule.points}
          </p>
          <p className="text-[11px] text-gray-500">
            {Math.abs(rule.points) === 1 ? 'ponto' : 'pontos'}
          </p>
        </div>
      </div>

      <p className="mt-3 text-sm break-words text-gray-400">
        {explainRule(rule, tableSize)}
      </p>

      <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
        {ranges.map((range, index) => (
          <span
            key={index}
            className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-gray-300"
          >
            {formatRange(range)}
          </span>
        ))}
        {rule.cumulative && (
          <span
            className="inline-flex items-center gap-1 rounded-md border border-yellow-400/30 bg-yellow-400/10 px-2 py-0.5 text-[11px] font-medium text-yellow-200"
            title="Os times que pontuam aqui também podem pontuar nas regras seguintes"
          >
            <Repeat className="h-3 w-3" />
            Acumulativa
          </span>
        )}
        <span className="sr-only">{formatPoints(rule.points)}</span>
      </div>
    </li>
  )
}
