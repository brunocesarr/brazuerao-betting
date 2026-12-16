'use client'

import TeamCrest from '@/components/betting/TeamCrest'
import { RELEGATION_SPOTS } from '@/components/betting/zones'
import { type TeamPrediction } from '@/types'
import { Crown, ShieldAlert, Trophy } from 'lucide-react'

interface PredictionSummaryProps {
  predictions: TeamPrediction[]
}

function MiniRow({ pred, tone }: { pred: TeamPrediction; tone: string }) {
  return (
    <li className="flex items-center gap-2.5 py-1.5">
      <span
        className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-bold tabular-nums ${tone}`}
      >
        {pred.position}
      </span>
      <TeamCrest src={pred.shieldUrl} name={pred.teamName} size={20} />
      <span className="truncate text-sm text-gray-200">{pred.teamName}</span>
    </li>
  )
}

/** "Your bet at a glance": champion, Libertadores spots and relegation zone. */
export default function PredictionSummary({
  predictions,
}: PredictionSummaryProps) {
  if (predictions.length < 8) return null

  const [champion, ...rest] = predictions
  const libertadores = rest.slice(0, 3)
  const relegated = predictions.slice(-RELEGATION_SPOTS)

  return (
    <div className="space-y-4">
      {/* Champion */}
      <div className="relative overflow-hidden rounded-3xl border border-yellow-400/30 bg-gradient-to-br from-yellow-400/[0.12] via-[#1b1a14] to-[#141414] p-5">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full bg-yellow-400/10 blur-2xl"
        />
        <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] text-yellow-300 uppercase">
          <Crown className="h-3.5 w-3.5" />
          Seu campeão
        </p>
        <div className="mt-3 flex items-center gap-3">
          <TeamCrest
            src={champion.shieldUrl}
            name={champion.teamName}
            size={48}
          />
          <p className="text-xl leading-tight font-black text-white">
            {champion.teamName}
          </p>
        </div>
      </div>

      {/* Libertadores + relegation */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <div className="rounded-2xl border border-white/10 bg-[#141414] p-4">
          <p className="text-primary-300 mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] uppercase">
            <Trophy className="h-3.5 w-3.5" />
            Libertadores
          </p>
          <ul className="divide-y divide-white/5">
            {libertadores.map((pred) => (
              <MiniRow
                key={pred.teamId}
                pred={pred}
                tone="bg-primary-500 text-white"
              />
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-red-500/20 bg-[#141414] p-4">
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] text-red-300 uppercase">
            <ShieldAlert className="h-3.5 w-3.5" />
            Rebaixados
          </p>
          <ul className="divide-y divide-white/5">
            {relegated.map((pred) => (
              <MiniRow
                key={pred.teamId}
                pred={pred}
                tone="bg-red-600 text-white"
              />
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
