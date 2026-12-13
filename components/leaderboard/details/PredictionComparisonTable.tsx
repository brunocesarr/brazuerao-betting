import { TeamShield } from '@/components/shared/TeamShield'
import {
  ComparisonRow,
  ComparisonSummary,
} from '@/utils/prediction-comparison.utils'

interface PredictionComparisonTableProps {
  rows: ComparisonRow[]
  summary: ComparisonSummary
  year: number
  username: string
  /** Group finalized by hand before the league ended. */
  partial: boolean
  ruleLabel: (ruleId: string) => string
}

const DeltaBadge = ({ delta }: { delta: number | null }) => {
  if (delta === null) return null
  if (delta === 0) {
    return (
      <span className="font-semibold text-green-400" title="Posição exata">
        =
      </span>
    )
  }

  const up = delta < 0
  const steps = Math.abs(delta)
  return (
    <span
      className={up ? 'text-sky-400' : 'text-orange-400'}
      title={`Terminou ${steps} posição(ões) ${up ? 'acima' : 'abaixo'} do apostado`}
    >
      {up ? '▲' : '▼'} {steps}
    </span>
  )
}

export const PredictionComparisonTable = ({
  rows,
  summary,
  year,
  username,
  partial,
  ruleLabel,
}: PredictionComparisonTableProps) => (
  <div className="mt-8 rounded-lg bg-[#242424] p-6">
    <h2 className="text-xl font-bold text-white">
      Aposta x Classificação final {year}
    </h2>
    <p className="mt-1 text-sm text-gray-400">
      {summary.exact} posição(ões) exata(s) · {summary.scoredTeams} time(s)
      pontuaram · {summary.points} ponto(s)
    </p>

    {partial && (
      <div
        role="status"
        className="mt-4 rounded-lg border border-yellow-300/40 bg-yellow-300/10 p-3 text-sm text-yellow-100"
      >
        ⚠️ Este bolão foi finalizado antes do fim do Brasileirão {year}. A
        classificação abaixo é a do momento da finalização, usada na pontuação.
      </div>
    )}

    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-700 text-gray-400">
            <th className="px-3 py-3 text-left font-medium">Pos.</th>
            <th className="px-3 py-3 text-left font-medium">
              Aposta de {username}
            </th>
            <th className="px-3 py-3 text-center font-medium">Terminou em</th>
            <th className="px-3 py-3 text-center font-medium">Pontos</th>
            <th className="px-3 py-3 text-left font-medium">
              Classificação final
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const exact = row.delta === 0
            const highlight = exact
              ? 'bg-green-500/10'
              : row.points > 0
                ? 'bg-yellow-400/5'
                : ''

            return (
              <tr
                key={row.position}
                className={`border-b border-gray-800 ${highlight}`}
              >
                <td className="px-3 py-3 font-semibold text-white">
                  {row.position}º
                </td>
                <td className="px-3 py-3 text-white">
                  <span className="inline-flex items-center gap-2">
                    <TeamShield
                      key={row.predictedShield}
                      src={row.predictedShield}
                    />
                    {row.predicted ?? '—'}
                  </span>
                </td>
                <td className="px-3 py-3 text-center text-gray-200">
                  {row.finishedAt !== null ? (
                    <span className="inline-flex items-center gap-2">
                      {row.finishedAt}º <DeltaBadge delta={row.delta} />
                    </span>
                  ) : (
                    <span className="text-gray-500">—</span>
                  )}
                </td>
                <td className="px-3 py-3 text-center">
                  {row.points > 0 && row.ruleIds.length > 0 ? (
                    <span className="whitespace-nowrap rounded-full bg-primary-600/30 px-2 py-0.5 text-xs font-semibold text-primary-50">
                      +{row.points} {row.ruleIds.map(ruleLabel).join(' + ')}
                    </span>
                  ) : (
                    <span className="text-gray-500">0</span>
                  )}
                </td>
                <td
                  className={`px-3 py-3 ${exact ? 'font-semibold text-green-400' : 'text-gray-300'}`}
                >
                  <span className="inline-flex items-center gap-2">
                    <TeamShield
                      key={row.actual?.shield}
                      src={row.actual?.shield}
                    />
                    {row.actual?.name ?? '—'}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>

    <p className="mt-4 text-xs text-gray-500">
      ▲ terminou acima do apostado · ▼ terminou abaixo · = posição exata. Cada
      time pontua uma vez, na regra de maior prioridade.
    </p>
  </div>
)
