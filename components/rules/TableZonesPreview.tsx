import {
  coveredPositions,
  type DisplayRule,
  getRuleMeta,
} from '@/components/rules/rules.utils'
import { cn } from '@/lib/utils'

interface TableZonesPreviewProps {
  rules: DisplayRule[]
  tableSize: number
}

/** One strip of 1..N positions per rule, highlighting where it scores. */
export default function TableZonesPreview({
  rules,
  tableSize,
}: TableZonesPreviewProps) {
  const positions = Array.from({ length: tableSize }, (_, i) => i + 1)

  return (
    <div className="min-w-0 space-y-4">
      {rules.map((rule) => {
        const meta = getRuleMeta(rule.ruleType)
        const covered = coveredPositions(rule, tableSize)

        return (
          <div key={rule.id} className="min-w-0">
            <div className="mb-1.5 flex items-start justify-between gap-3">
              {/*
                Antes: "truncate" (nowrap) fazia o texto pedir a largura inteira
                e esticava a coluna do grid no mobile. Agora quebra em até 2 linhas.
              */}
              <p className="flex min-w-0 flex-1 items-start gap-2 text-sm text-gray-200">
                <span
                  className={cn(
                    'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                    meta.dot
                  )}
                />
                <span
                  className="line-clamp-2 min-w-0 break-words"
                  title={rule.description}
                >
                  {rule.description}
                </span>
              </p>
              <span className="text-primary-200 shrink-0 pt-0.5 text-xs font-bold tabular-nums">
                +{rule.points}
              </span>
            </div>
            <div
              className="grid grid-cols-10 gap-0.5 min-[360px]:gap-1 sm:grid-cols-20"
              aria-label={`Posições pontuadas por ${rule.description}`}
            >
              {positions.map((position) => {
                const rangeIndex = covered.get(position)
                const on = rangeIndex !== undefined
                return (
                  <span
                    key={position}
                    className={cn(
                      'grid h-7 min-w-0 place-items-center rounded-md text-[10px] font-bold tabular-nums transition-colors',
                      on
                        ? meta.cell[rangeIndex % 2]
                        : 'bg-white/[0.04] text-gray-600'
                    )}
                    title={`${position}º${on ? ' · pontua' : ''}`}
                  >
                    {position}
                  </span>
                )
              })}
            </div>
          </div>
        )
      })}
      <p className="text-xs text-gray-500">
        Faixas da mesma regra aparecem em tons alternados.
      </p>
    </div>
  )
}
