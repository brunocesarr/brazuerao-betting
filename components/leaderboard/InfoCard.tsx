import { RuleBet } from '@/types'

type InfoRule = Pick<RuleBet, 'id' | 'description' | 'points'> & {
  cumulative?: boolean
}

interface InfoCardProps {
  rules: InfoRule[]
  /** Shown in the title when viewing a past season's rules. */
  year?: number
}

export const InfoCard = ({ rules, year }: InfoCardProps) => {
  const hasCumulative = rules.some((rule) => rule.cumulative)

  return (
    <div className="mt-8 rounded-lg border border-green-500/30 bg-green-500/10 p-6">
      <div className="flex items-start gap-4">
        <div className="text-4xl">💡</div>
        <div>
          <h3 className="mb-2 text-lg font-bold text-white">
            Como funciona a pontuação{year ? ` em ${year}` : ''}
          </h3>
          <ul className="text-sm leading-relaxed text-gray-300 space-y-1">
            {rules.map((rule) => (
              <li key={rule.id}>
                • <strong>{rule.description}:</strong> {rule.points}{' '}
                {rule.points > 1 ? 'pontos' : 'ponto'}
                {rule.cumulative && ' (também pontua nas regras seguintes)'}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-gray-300">
            {hasCumulative
              ? 'Nesta temporada, o campeão acertado também soma a posição exata. Os demais times pontuam uma única vez, na regra de maior prioridade.'
              : 'Cada time pontua uma única vez, na regra de maior prioridade que acertar.'}{' '}
            Entre em contato com o líder do grupo para mais detalhes ou dúvidas.
          </p>
        </div>
      </div>
    </div>
  )
}
