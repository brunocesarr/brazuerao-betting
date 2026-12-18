'use client'

import { ArrowRight, Rocket } from 'lucide-react'
import Link from 'next/link'
import CountdownTimer from './CountdownTimer'
import { CTA_PRIMARY, CTA_SECONDARY, type HomePhase } from './home-phase'

interface HeroLink {
  href: string
  label: string
}

interface HeroContent {
  badge: string
  title: string
  highlight: string
  subtitle: string
  primary: HeroLink
  secondary: HeroLink
}

const heroContent = (
  phase: HomePhase,
  year: number,
  isAuthenticated: boolean
): HeroContent => {
  switch (phase) {
    case 'open':
      return {
        badge: `🟢 Apostas abertas · Temporada ${year}`,
        title: 'Quem vai levantar a taça em',
        highlight: `${year}?`,
        subtitle:
          'Monte a sua tabela final do Brasileirão, desafie seus amigos e prove quem entende mais de futebol.',
        primary: isAuthenticated
          ? { href: '/betting', label: 'Fazer minha aposta' }
          : { href: '/register', label: 'Criar conta e apostar' },
        secondary: { href: '/leaderboard', label: 'Ver classificação' },
      }
    case 'live':
      return {
        badge: `⚽ Bola rolando · Temporada ${year}`,
        title: 'O Brasileirão',
        highlight: `${year} está em jogo`,
        subtitle:
          'As apostas estão fechadas. Acompanhe a tabela rodada a rodada e veja quem está na frente no seu grupo.',
        primary: { href: '/leaderboard', label: 'Ver classificação' },
        secondary: isAuthenticated
          ? { href: '/betting', label: 'Ver minha aposta' }
          : { href: '/login', label: 'Entrar' },
      }
    case 'finished':
      return {
        badge: `🏆 Temporada ${year} encerrada`,
        title: 'Temporada encerrada.',
        highlight: 'Salve, campeões!',
        subtitle: `O ranking final de ${year} está salvo para sempre. Veja quem foi o grande vencedor de cada grupo.`,
        primary: { href: '/leaderboard', label: 'Ver campeões' },
        secondary: isAuthenticated
          ? { href: '/user/groups', label: 'Meus grupos' }
          : { href: '/register', label: 'Criar conta grátis' },
      }
    default:
      return {
        badge: `⏳ Em breve · Temporada ${year}`,
        title: 'A próxima temporada',
        highlight: 'vem aí',
        subtitle:
          'Crie sua conta, monte seu grupo e esteja pronto quando as apostas abrirem.',
        primary: isAuthenticated
          ? { href: '/user/groups', label: 'Criar um grupo' }
          : { href: '/register', label: 'Criar conta grátis' },
        secondary: { href: '#como-funciona', label: 'Como funciona' },
      }
  }
}

/** Decorative podium shown when there is no countdown. */
function Podium() {
  const steps = [
    { place: '2º', height: 'h-24', color: 'from-gray-200 to-gray-400' },
    { place: '1º', height: 'h-36', color: 'from-yellow-200 to-yellow-500' },
    { place: '3º', height: 'h-16', color: 'from-orange-200 to-orange-500' },
  ]

  return (
    <div
      aria-hidden="true"
      className="relative mx-auto flex max-w-sm items-end justify-center gap-2 pt-20 sm:gap-3 sm:pt-24"
    >
      <span className="animate-float absolute top-0 left-1/2 -translate-x-1/2 text-6xl sm:text-7xl drop-shadow-2xl">
        🏆
      </span>
      {steps.map((step) => (
        <div
          key={step.place}
          className={`flex w-20 items-start sm:w-24 justify-center rounded-t-2xl bg-gradient-to-b pt-3 text-2xl font-extrabold text-gray-900/80 shadow-xl ${step.height} ${step.color}`}
        >
          {step.place}
        </div>
      ))}
    </div>
  )
}

function HeroSkeleton() {
  return (
    <div className="space-y-5" aria-hidden="true">
      <div className="mx-auto h-8 w-56 animate-pulse rounded-full bg-white/10 lg:mx-0" />
      <div className="mx-auto h-14 w-full max-w-lg animate-pulse rounded-xl bg-white/10 lg:mx-0" />
      <div className="mx-auto h-6 w-4/5 animate-pulse rounded-lg bg-white/10 lg:mx-0" />
      <div className="mx-auto h-12 w-64 animate-pulse rounded-xl bg-white/10 lg:mx-0" />
    </div>
  )
}

interface HomeHeroProps {
  phase: HomePhase
  year: number
  betsCloseAt: Date | null
  isAuthenticated: boolean
  userName?: string | null
  /** Called when the bets countdown reaches zero. */
  onBetsClosed?: () => void
}

export default function HomeHero({
  phase,
  year,
  betsCloseAt,
  isAuthenticated,
  userName,
  onBetsClosed,
}: HomeHeroProps) {
  const content = heroContent(phase, year, isAuthenticated)
  const firstName = userName?.trim().split(/\s+/)[0]

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-primary-700 via-primary-900 to-[#1a1a1a]">
      {/* Background */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="animate-blob absolute -top-32 -left-24 h-80 w-80 rounded-full bg-primary-400/30 blur-3xl" />
        <div className="animate-blob animation-delay-2000 absolute top-24 -right-24 h-96 w-96 rounded-full bg-yellow-400/10 blur-3xl" />
      </div>

      <div className="relative container mx-auto max-w-6xl px-4 pt-8 pb-16 md:pt-14 md:pb-28">
        {/* New version announcement */}
        <Link
          href="#novidades"
          className="group mx-auto mb-10 flex w-fit items-center gap-2 rounded-full border border-yellow-300/30 bg-yellow-300/10 px-4 py-1.5 text-sm font-medium text-yellow-100 transition-colors hover:bg-yellow-300/20 lg:mx-0"
        >
          <Rocket className="h-4 w-4 text-yellow-300" aria-hidden="true" />
          Nova versão chegando
          <span className="hidden text-yellow-100/70 sm:inline">
            · veja as novidades
          </span>
          <ArrowRight
            className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>

        <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="text-center lg:text-left">
            {phase === 'loading' ? (
              <HeroSkeleton />
            ) : (
              <div className="animate-fade-in-up">
                {isAuthenticated && firstName && (
                  <p className="mb-3 text-base font-medium text-primary-100">
                    Olá, {firstName}! 👋
                  </p>
                )}

                <span className="mb-5 inline-block rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold backdrop-blur-sm">
                  {content.badge}
                </span>

                <h1 className="mb-5 text-3xl leading-tight font-extrabold tracking-tight break-words min-[360px]:text-4xl sm:text-5xl md:text-6xl">
                  {content.title}{' '}
                  <span className="bg-gradient-to-r from-yellow-200 via-yellow-300 to-yellow-500 bg-clip-text text-transparent">
                    {content.highlight}
                  </span>
                </h1>

                <p className="mx-auto mb-8 max-w-xl text-base leading-relaxed sm:text-lg text-primary-100 md:text-xl lg:mx-0">
                  {content.subtitle}
                </p>

                <div className="flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
                  <Link href={content.primary.href} className={CTA_PRIMARY}>
                    {content.primary.label}
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Link>
                  <Link href={content.secondary.href} className={CTA_SECONDARY}>
                    {content.secondary.label}
                  </Link>
                </div>
              </div>
            )}
          </div>

          <div>
            {phase === 'open' && betsCloseAt ? (
              <div className="mx-auto max-w-md">
                <CountdownTimer
                  targetDate={betsCloseAt}
                  onComplete={onBetsClosed}
                />
                <p className="mt-3 text-center text-xs text-primary-100/80">
                  Prazo geral da temporada. Cada grupo pode ter o seu próprio
                  prazo.
                </p>
              </div>
            ) : (
              <Podium />
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
