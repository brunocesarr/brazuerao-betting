import { cn } from '@/lib/utils'
import type { ActiveSeasonAPIResponse, UserBetAPIResponse } from '@/types/api'
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Crown,
  Flag,
  Lock,
  Sparkles,
} from 'lucide-react'
import Link from 'next/link'

interface ProfileBetStatusProps {
  /** Bets of the user in `seasonYear` (one per group + the default one). */
  bets: UserBetAPIResponse[]
  seasonYear: number
  seasonStatus?: ActiveSeasonAPIResponse['status']
}

/** "Your season at a glance": bet saved or not, champion and last place. */
export default function ProfileBetStatus({
  bets,
  seasonYear,
  seasonStatus,
}: ProfileBetStatusProps) {
  const latest = [...bets].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  )[0]
  const champion = latest?.predictions?.[0]
  const lastPlace = latest?.predictions?.[latest.predictions.length - 1]
  const groupBets = bets.filter((bet) => bet.groupId !== null).length

  const isFinished = seasonStatus === 'FINISHED'
  const isUpcoming = seasonStatus === 'UPCOMING'

  const state = isFinished
    ? {
        icon: Lock,
        title: `Temporada ${seasonYear} encerrada`,
        text: 'Confira como você terminou no ranking dos seus grupos.',
        tone: 'border-white/10',
        iconTone: 'bg-white/10 text-gray-300',
      }
    : isUpcoming
      ? {
          icon: CalendarClock,
          title: `Apostas ${seasonYear} em breve`,
          text: `As apostas abrem em 01/01/${seasonYear}. Prepare seu palpite!`,
          tone: 'border-yellow-300/30',
          iconTone: 'bg-yellow-300/15 text-yellow-200',
        }
      : latest
        ? {
            icon: CheckCircle2,
            title: 'Aposta salva',
            text: `Atualizada em ${new Date(latest.updatedAt).toLocaleString(
              'pt-BR',
              {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }
            )}${groupBets > 0 ? ` · ${groupBets} grupo(s)` : ''}.`,
            tone: 'border-primary-400/30',
            iconTone: 'bg-primary-500/15 text-primary-200',
          }
        : {
            icon: Sparkles,
            title: 'Você ainda não apostou',
            text: `Monte sua classificação do Brasileirão ${seasonYear} antes do prazo.`,
            tone: 'border-yellow-300/30',
            iconTone: 'bg-yellow-300/15 text-yellow-200',
          }

  const Icon = state.icon

  return (
    <section
      aria-label={`Sua aposta ${seasonYear}`}
      className={cn(
        'overflow-hidden rounded-3xl border bg-[#141414] shadow-xl',
        state.tone
      )}
    >
      <div className="p-5">
        <p className="text-primary-300 text-[11px] font-semibold tracking-[0.18em] uppercase">
          Sua aposta · {seasonYear}
        </p>
        <div className="mt-3 flex items-start gap-3">
          <span
            className={cn(
              'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
              state.iconTone
            )}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div>
            <p className="font-bold text-white">{state.title}</p>
            <p className="mt-0.5 text-sm text-gray-400">{state.text}</p>
          </div>
        </div>
      </div>

      {champion && (
        <dl className="grid grid-cols-2 border-t border-white/10">
          <div className="border-r border-white/10 p-4">
            <dt className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-yellow-300 uppercase">
              <Crown className="h-3.5 w-3.5" />
              Seu campeão
            </dt>
            <dd className="mt-1 truncate text-sm font-bold text-white">
              {champion}
            </dd>
          </div>
          <div className="p-4">
            <dt className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-red-300 uppercase">
              <Flag className="h-3.5 w-3.5" />
              Seu lanterna
            </dt>
            <dd className="mt-1 truncate text-sm font-bold text-white">
              {lastPlace}
            </dd>
          </div>
        </dl>
      )}

      {!isUpcoming && (
        <div className="border-t border-white/10 p-3">
          <Link
            href={isFinished ? '/leaderboard' : '/betting'}
            className="btn-primary w-full rounded-xl py-3"
          >
            {isFinished
              ? 'Ver ranking'
              : latest
                ? 'Revisar minha classificação'
                : 'Montar minha classificação'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </section>
  )
}
