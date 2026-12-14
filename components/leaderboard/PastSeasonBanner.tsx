import { Archive, ArrowRight } from 'lucide-react'

interface PastSeasonBannerProps {
  year: number
  activeYear: number
  onBackToActive: () => void
}

export const PastSeasonBanner = ({
  year,
  activeYear,
  onBackToActive,
}: PastSeasonBannerProps) => (
  <div
    role="status"
    className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-yellow-300/25 bg-yellow-300/[0.06] p-4 sm:flex-row sm:items-center"
  >
    <div className="flex items-start gap-3 text-yellow-100 sm:items-center">
      <Archive className="mt-0.5 h-5 w-5 shrink-0 sm:mt-0" aria-hidden />
      <p className="text-sm">
        Você está vendo a temporada <strong>{year}</strong>. Os resultados são
        históricos e não podem ser alterados.
      </p>
    </div>
    <button
      type="button"
      onClick={onBackToActive}
      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold whitespace-nowrap text-white transition-colors hover:bg-white/10"
    >
      Voltar para {activeYear}
      <ArrowRight className="h-4 w-4" />
    </button>
  </div>
)
