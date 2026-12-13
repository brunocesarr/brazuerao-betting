'use client'

import { useSeason } from '@/lib/contexts/SeasonContext'
import { useNow } from '@/lib/hooks/useNow'
import {
  formatDeadline,
  getSeasonBadge,
  type SeasonBadge,
} from '@/utils/season-status.utils'
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  ListOrdered,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

// ============================================================================
// CONSTANTS
// ============================================================================

/** Auth flow pages render their own minimal layout. */
const HIDDEN_ON = ['/login', '/register', '/forgot-password', '/reset-password']

const FOOTER_LINKS: {
  href: string
  label: string
  icon: LucideIcon
  requiresAuth: boolean
}[] = [
  {
    href: '/leaderboard',
    label: 'Classificação',
    icon: Trophy,
    requiresAuth: false,
  },
  {
    href: '/betting',
    label: 'Minhas Apostas',
    icon: ListOrdered,
    requiresAuth: true,
  },
  { href: '/user/groups', label: 'Grupos', icon: Users, requiresAuth: true },
  {
    href: '/rules',
    label: 'Regras de pontuação',
    icon: BookOpen,
    requiresAuth: false,
  },
]

const HOW_IT_WORKS = [
  'Monte sua tabela',
  'Pontue nos acertos',
  'Suba no ranking',
]

const STANDINGS_SOURCE_URL = 'https://ge.globo.com/futebol/brasileirao-serie-a/'

// ============================================================================
// CTA BY SEASON PHASE
// ============================================================================

interface FooterCta {
  eyebrow: string
  title: string
  description: string
  href: string
  action: string
}

function getFooterCta(
  badge: SeasonBadge | null,
  year: number,
  isAuthenticated: boolean
): FooterCta {
  if (badge?.betsOpen && badge.deadline) {
    const until = formatDeadline(badge.deadline)
    return isAuthenticated
      ? {
          eyebrow: badge.tone === 'urgent' ? 'Reta final' : 'Apostas abertas',
          title: 'Sua tabela está afiada?',
          description: `Dá para ajustar a aposta até ${until} (horário de Brasília). Depois disso, é torcer.`,
          href: '/betting',
          action: 'Revisar minha aposta',
        }
      : {
          eyebrow: 'Ainda dá tempo',
          title: `Monte sua tabela do Brasileirão ${year}`,
          description: `As apostas fecham em ${until} (horário de Brasília). Crie sua conta e entre na disputa.`,
          href: '/register',
          action: 'Criar minha conta',
        }
  }

  if (badge?.tone === 'live') {
    return {
      eyebrow: 'Bola rolando',
      title: 'Quem lidera o seu grupo?',
      description:
        'A classificação muda a cada rodada. Confira sua posição e provoque os amigos.',
      href: '/leaderboard',
      action: 'Ver classificação',
    }
  }

  if (badge?.tone === 'finished') {
    return {
      eyebrow: `Temporada ${year} encerrada`,
      title: 'Conheça os campeões',
      description:
        'O ranking final está fechado: veja quem levou a taça e quem paga a conta.',
      href: '/leaderboard',
      action: 'Ver ranking final',
    }
  }

  return {
    eyebrow: 'Próxima temporada',
    title: 'Chame a galera para o bolão',
    description:
      'Crie um grupo, defina as regras e prepare a disputa da próxima temporada.',
    href: isAuthenticated ? '/user/groups' : '/register',
    action: isAuthenticated ? 'Criar um grupo' : 'Criar minha conta',
  }
}

// ============================================================================
// COMPONENT
// ============================================================================

export default function Footer() {
  const pathname = usePathname() ?? '/'
  const { season, year } = useSeason()
  const { status } = useSession()
  const now = useNow(60_000)

  if (HIDDEN_ON.some((path) => pathname.startsWith(path))) return null

  const isAuthenticated = status === 'authenticated'
  const badge = getSeasonBadge(season, now)
  const cta = getFooterCta(badge, year, isAuthenticated)
  const links = FOOTER_LINKS.filter(
    (link) => !link.requiresAuth || isAuthenticated
  )
  const currentYear = new Date().getFullYear()

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  return (
    <footer className="relative overflow-hidden bg-primary-900 text-white">
      <div
        aria-hidden
        className="h-1 bg-gradient-to-r from-primary-400 via-yellow-400 to-primary-400"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 left-1/2 h-64 w-[40rem] -translate-x-1/2 rounded-full bg-primary-500/15 blur-3xl"
      />

      <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-12 md:gap-8 lg:py-14">
        {/* Brand */}
        <div className="md:col-span-5">
          <Link
            href="/"
            aria-label="Brazuerão — página inicial"
            className="group inline-flex items-center gap-3"
          >
            <span className="relative h-11 w-11 overflow-hidden rounded-xl bg-white/10 ring-1 ring-white/15 transition-transform duration-300 group-hover:scale-105">
              <Image
                src="/logo.ico"
                alt=""
                fill
                sizes="44px"
                className="object-contain p-1"
              />
            </span>
            <span className="text-xl font-extrabold tracking-tight">
              Brazu<span className="text-primary-300">erão</span>
            </span>
          </Link>

          <p className="mt-4 max-w-sm text-sm leading-relaxed text-primary-100/80">
            O bolão da tabela final do Brasileirão. Monte sua classificação,
            desafie os amigos e prove quem entende de futebol.
          </p>

          <ol aria-label="Como funciona" className="mt-6 flex flex-wrap gap-2">
            {HOW_IT_WORKS.map((step, index) => (
              <li
                key={step}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 text-xs text-white/85"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-yellow-400 text-[11px] font-bold text-primary-900">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        {/* Links */}
        <nav aria-label="Links do rodapé" className="md:col-span-3">
          <h2 className="text-xs font-bold uppercase tracking-widest text-yellow-300">
            Navegar
          </h2>
          <ul className="mt-4 space-y-2.5">
            {links.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="group inline-flex items-center gap-2 text-sm text-white/75 transition-colors hover:text-white"
                >
                  <Icon
                    aria-hidden
                    className="h-4 w-4 text-primary-300 transition-colors group-hover:text-yellow-300"
                  />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Phase-aware call to action */}
        <div className="md:col-span-4">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-primary-700 to-primary-800 p-5 shadow-xl">
            <Trophy
              aria-hidden
              className="pointer-events-none absolute -bottom-4 -right-4 h-24 w-24 rotate-12 text-yellow-400/10"
            />
            <p className="text-xs font-bold uppercase tracking-widest text-yellow-300">
              {cta.eyebrow}
            </p>
            <p className="mt-2 text-lg font-bold">{cta.title}</p>
            <p className="mt-1.5 text-sm text-primary-100/80">
              {cta.description}
            </p>
            <Link
              href={cta.href}
              className="relative mt-4 inline-flex items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-primary-900 shadow-md shadow-yellow-500/20 transition hover:-translate-y-0.5 hover:bg-yellow-300"
            >
              {cta.action}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-3 px-4 py-5 text-xs text-white/60 sm:px-6 md:flex-row md:justify-between">
          <p>
            © {currentYear}{' '}
            <span className="font-semibold text-white">Brazuerão</span>. Todos
            os direitos reservados.
          </p>
          <p className="text-center">
            Feito para os amantes do futebol brasileiro · Tabela:{' '}
            <a
              href={STANDINGS_SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-white/30 underline-offset-2 transition-colors hover:text-white"
            >
              ge.globo
            </a>
          </p>
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            Voltar ao topo
            <ArrowUp className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </div>
    </footer>
  )
}
