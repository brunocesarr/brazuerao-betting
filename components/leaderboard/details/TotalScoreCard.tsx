import { Trophy } from 'lucide-react'

interface TotalScoreCardProps {
  totalScore: number
  scoredRulesCount: number
}

export const TotalScoreCard = ({
  totalScore,
  scoredRulesCount,
}: TotalScoreCardProps) => (
  <div className="mb-6 rounded-2xl bg-gradient-to-br from-green-500 to-green-600 p-5 shadow-lg sm:mb-8 sm:p-8">
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="mb-1 text-sm font-medium text-white/80">
          Pontuação Total
        </p>
        <p className="text-4xl font-bold text-white tabular-nums sm:text-5xl">
          {totalScore}
        </p>
        <p className="mt-2 text-sm text-white/70">
          {scoredRulesCount} regras pontuadas
        </p>
      </div>
      <div className="shrink-0 rounded-full bg-white/20 p-3 sm:p-4">
        <Trophy className="h-8 w-8 text-white sm:h-12 sm:w-12" />
      </div>
    </div>
  </div>
)
