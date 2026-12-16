'use client'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { type SeasonSummaryAPIResponse } from '@/types/api'

const STATUS_LABEL: Record<SeasonSummaryAPIResponse['status'], string> = {
  UPCOMING: 'em breve',
  OPEN: 'apostas abertas',
  LOCKED: 'em andamento',
  FINISHED: 'encerrada',
}

interface SeasonSelectorProps {
  seasons: SeasonSummaryAPIResponse[]
  value: number
  onChange: (year: number) => void
}

export function SeasonSelector({
  seasons,
  value,
  onChange,
}: SeasonSelectorProps) {
  return (
    <div className="w-full">
      <label className="text-md mb-4 block font-bold text-gray-400">
        Temporada
      </label>
      <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
        <SelectTrigger className="h-10 w-full bg-white px-4 text-center hover:cursor-pointer">
          <SelectValue placeholder="Selecione a temporada" />
        </SelectTrigger>
        <SelectContent>
          {seasons.map((season) => (
            <SelectItem
              key={season.year}
              value={String(season.year)}
              className="hover:cursor-pointer"
            >
              {season.year} · {STATUS_LABEL[season.status]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
