import { useLeaderboard } from '@/lib/contexts/LeaderboardContext'
import { Archive, BarChart3, ListOrdered } from 'lucide-react'
import Link from 'next/link'

export const EmptyState = ({
  pastSeason = false,
}: {
  pastSeason?: boolean
}) => {
  const { username } = useLeaderboard()
  const Icon = pastSeason ? Archive : BarChart3

  return (
    <div className="border-primary-500/20 from-primary-700/20 flex flex-col items-center justify-center rounded-3xl border border-dashed bg-gradient-to-b to-transparent px-6 py-12 text-center lg:py-16">
      <span className="bg-primary-500/15 text-primary-300 mb-4 grid h-16 w-16 place-items-center rounded-2xl">
        <Icon className="h-8 w-8" />
      </span>
      <h3 className="text-lg font-bold text-white lg:text-xl">
        {pastSeason
          ? 'Nenhuma classificação nesta temporada'
          : 'Nenhuma classificação disponível'}
      </h3>
      <p className="mt-2 max-w-md text-sm text-gray-400">
        {pastSeason
          ? 'Não há previsões registradas para este grupo nesta temporada.'
          : 'As previsões ainda não foram registradas ou o grupo está vazio. Seja o primeiro a apostar!'}
      </p>
      {!pastSeason && (
        <Link
          href={username ? '/betting' : '/login'}
          className="btn-primary mt-6 rounded-xl px-8 py-3"
        >
          <ListOrdered className="h-4 w-4" />
          Fazer aposta
        </Link>
      )}
    </div>
  )
}
