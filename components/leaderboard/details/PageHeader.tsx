import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'

export const PageHeader = () => (
  <div className="mb-6 sm:mb-8">
    <Link
      href="/leaderboard"
      className="mb-3 -ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-gray-400 transition-colors hover:text-white sm:mb-4 sm:text-base"
    >
      <ArrowLeft size={20} />
      Voltar para Classificação
    </Link>
    <h1 className="mb-2 text-2xl font-bold text-white sm:text-3xl">
      Detalhes da Pontuação
    </h1>
    <p className="text-sm text-gray-400 sm:text-base">
      Veja como seus pontos foram distribuídos
    </p>
  </div>
)
