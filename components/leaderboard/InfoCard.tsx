import { getRuleMeta } from '@/components/rules/rules.utils'
import { cn } from '@/lib/utils'
import type { RuleBet } from '@/types'
import { ArrowRight, Lightbulb, Repeat } from 'lucide-react'
import Link from 'next/link'

type InfoRule = Pick<RuleBet, 'id' | 'description' | 'points'> & {
  ruleType?: string
  cumulative?: boolean
}

interface InfoCardProps {
  rules: InfoRule[]
  /** Season whose rules are shown. */
  year?: number
  /** When set, links to the group's rules page for that season. */
  groupId?: string
}

export const InfoCard = ({ rules, year, groupId }: InfoCardProps) => {
  const hasCumulative = rules.some((rule) => rule.cumulative)
  const params = new URLSearchParams()
  if (year) params.set('season', String(year))
  if (groupId) params.set('groupId', groupId)

  return (
    <section className="border-primary-400/20 rounded-3xl border bg-[#141414] p-5 shadow-xl sm:p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="bg-primary-500/15 text-primary-300 grid h-9 w-9 shrink-0 place-items-center rounded-xl">
            <Lightbulb className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-white sm:text-lg">
              Como funciona a pontuação{year ? ` em ${year}` : ''}
            </h3>
            <p className="text-xs text-gray-400">
              {hasCumulative
                ? 'Nesta temporada, o campeão acertado também soma a posição exata. Os demais times pontuam uma única vez, na regra de maior prioridade.'
                : 'Cada time pontua uma única vez, na regra de maior prioridade que acertar.'}
            </p>
          </div>
        </div>
        <Link
          href={`/rules${params.toString() ? `?${params}` : ''}`}
          className="text-primary-200 hover:text-primary-100 inline-flex shrink-0 items-center gap-1 text-sm font-semibold"
        >
          Ver regras completas
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rules.map((rule, index) => {
          const meta = getRuleMeta(rule.ruleType ?? '')
          const Icon = meta.icon
          return (
            <li
              key={rule.id}
              className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3"
            >
              <span
                className={cn(
                  'grid h-9 w-9 shrink-0 place-items-center rounded-xl border',
                  meta.accent
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold tracking-wider text-gray-500 uppercase">
                  {index + 1}ª regra
                </p>
                <p className="truncate text-sm font-semibold text-white">
                  {rule.description}
                </p>
                {rule.cumulative && (
                  <p className="flex items-center gap-1 text-[11px] text-yellow-200">
                    <Repeat className="h-3 w-3" />
                    Também pontua nas seguintes
                  </p>
                )}
              </div>
              <span className="text-primary-200 shrink-0 text-lg font-black tabular-nums">
                +{rule.points}
              </span>
            </li>
          )
        })}
      </ul>

      <p className="mt-4 text-xs text-gray-500">
        Dúvidas? Fale com o líder do grupo.
      </p>
    </section>
  )
}
