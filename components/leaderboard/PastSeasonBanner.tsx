import { Button } from '@/components/shared/Button'
import { Archive } from 'lucide-react'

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
  <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-4 sm:flex-row sm:items-center">
    <div className="flex items-start gap-3 text-yellow-100 sm:items-center">
      {/* shrink-0: in a narrow flex row the icon would be squeezed by the text */}
      <Archive size={20} className="mt-0.5 shrink-0 sm:mt-0" aria-hidden />
      <p className="text-sm">
        Você está vendo a temporada <strong>{year}</strong>. Os resultados são
        históricos e não podem ser alterados.
      </p>
    </div>
    <Button
      type="button"
      variant="outline"
      className="w-full shrink-0 whitespace-nowrap sm:w-auto"
      onClick={onBackToActive}
    >
      Voltar para {activeYear}
    </Button>
  </div>
)
