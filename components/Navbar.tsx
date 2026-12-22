'use client'

import { useSeason } from '@/lib/contexts/SeasonContext'
import { useNow } from '@/lib/hooks/useNow'
import { disablePushOnSignOut } from '@/lib/push-client'
import {
  formatDeadline,
  formatRemaining,
  getSeasonBadge,
  type SeasonBadge,
  type SeasonTone,
} from '@/utils/season-status.utils'
import {
  BookOpen,
  CalendarClock,
  ChevronDown,
  Flag,
  ListOrdered,
  LogOut,
  Menu,
  Timer,
  Trophy,
  User,
  Users,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { signOut, useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useId, useRef, useState } from 'react'

// ============================================================================
// TYPES & CONSTANTS
// ============================================================================

interface NavLink {
  href: string
  label: string
  icon: LucideIcon
  requiresAuth: boolean
}

const NAV_LINKS: NavLink[] = [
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
  { href: '/rules', label: 'Regras', icon: BookOpen, requiresAuth: false },
]

const USER_MENU_LINKS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/user/profile', label: 'Meu perfil', icon: User },
  { href: '/user/groups', label: 'Meus grupos', icon: Users },
]

const TONE_STYLES: Record<
  SeasonTone,
  { surface: string; dot: string; icon: LucideIcon; ping: boolean }
> = {
  open: {
    surface: 'border-primary-300/30 bg-primary-400/10 text-primary-50',
    dot: 'bg-primary-300',
    icon: Timer,
    ping: false,
  },
  urgent: {
    surface: 'border-yellow-300/50 bg-yellow-400/15 text-yellow-100',
    dot: 'bg-yellow-300',
    icon: Zap,
    ping: true,
  },
  live: {
    surface: 'border-primary-300/30 bg-primary-400/10 text-primary-50',
    dot: 'bg-primary-300',
    icon: Trophy,
    ping: true,
  },
  finished: {
    surface: 'border-white/15 bg-white/5 text-white/85',
    dot: 'bg-white/60',
    icon: Flag,
    ping: false,
  },
  upcoming: {
    surface: 'border-purple-300/30 bg-purple-500/15 text-purple-100',
    dot: 'bg-purple-300',
    icon: CalendarClock,
    ping: false,
  },
}

/**
 * Gold call-to-action. No `display` here: callers choose it (inline-flex,
 * flex, hidden sm:inline-flex...). Never wraps, never shrinks.
 */
const GOLD_BUTTON =
  'shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-primary-900 shadow-md shadow-yellow-500/20 transition hover:-translate-y-0.5 hover:bg-yellow-300'

// ============================================================================
// HELPERS
// ============================================================================

/** Active on the page itself and on its subpages. */
const isActivePath = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`)

const getInitials = (name?: string | null) => {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0][0]
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return `${first}${last}`.toUpperCase()
}

const deadlineTitle = (badge: SeasonBadge) =>
  badge.betsOpen && badge.deadline
    ? `Apostas até ${formatDeadline(badge.deadline)} (horário de Brasília)`
    : undefined

// ============================================================================
// SMALL COMPONENTS
// ============================================================================

function SeasonIndicator({ tone }: { tone: SeasonTone }) {
  const style = TONE_STYLES[tone]
  const Icon = style.icon

  if (!style.ping) return <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />

  return (
    <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
      <span
        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${style.dot}`}
      />
      <span
        className={`relative inline-flex h-2 w-2 rounded-full ${style.dot}`}
      />
    </span>
  )
}

function SeasonPill({
  badge,
  className = '',
}: {
  badge: SeasonBadge
  className?: string
}) {
  return (
    <Link
      href={badge.betsOpen ? '/betting' : '/leaderboard'}
      title={deadlineTitle(badge)}
      className={`shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs transition-colors hover:bg-white/10 ${TONE_STYLES[badge.tone].surface} ${className}`}
    >
      <SeasonIndicator tone={badge.tone} />
      <span className="font-semibold">{badge.label}</span>
      {badge.detail && <span className="opacity-80">· {badge.detail}</span>}
    </Link>
  )
}

/**
 * "Apostar agora" with the countdown built in, so the navbar does not need
 * a separate season pill while bets are open. Pulses in the final 48h.
 */
function BetNowButton({
  badge,
  now,
  className = '',
  onClick,
}: {
  badge: SeasonBadge
  now: number
  className?: string
  onClick?: () => void
}) {
  const remaining = badge.deadline ? badge.deadline.getTime() - now : 0
  const urgent = badge.tone === 'urgent'

  return (
    <Link
      href="/betting"
      onClick={onClick}
      title={deadlineTitle(badge)}
      className={`${GOLD_BUTTON} ${urgent ? 'animate-pulse-subtle' : ''} ${className}`}
    >
      <Zap className="h-4 w-4" aria-hidden />
      Apostar agora
      {remaining > 0 && (
        <span className="rounded-md bg-primary-900/10 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">
          <span className="sr-only">, fecha em </span>
          {formatRemaining(remaining)}
        </span>
      )}
    </Link>
  )
}

function MobileSeasonCard({
  badge,
  year,
}: {
  badge: SeasonBadge
  year: number
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${TONE_STYLES[badge.tone].surface}`}
    >
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-widest opacity-70">
          Brasileirão {year}
        </p>
        <p className="text-sm font-semibold">
          {badge.label}
          {badge.detail && (
            <span className="font-normal opacity-80"> · {badge.detail}</span>
          )}
        </p>
        {badge.betsOpen && badge.deadline && (
          <p className="mt-0.5 text-xs opacity-70">
            Até {formatDeadline(badge.deadline)} (Brasília)
          </p>
        )}
      </div>
      <SeasonIndicator tone={badge.tone} />
    </div>
  )
}

function Avatar({
  name,
  size = 'md',
}: {
  name?: string | null
  size?: 'md' | 'lg'
}) {
  const dimensions = size === 'lg' ? 'h-11 w-11 text-base' : 'h-9 w-9 text-sm'
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary-400 to-primary-600 font-bold text-white ring-2 ring-yellow-300/70 ${dimensions}`}
    >
      {getInitials(name)}
    </span>
  )
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function Navbar() {
  const { season, year } = useSeason()
  const { data: session, status } = useSession()
  const pathname = usePathname() ?? '/'
  const now = useNow(30_000)
  const badge = getSeasonBadge(season, now)

  // Menus remember the path they were opened on: navigating closes them
  // without any effect.
  const [mobileOpenAt, setMobileOpenAt] = useState<string | null>(null)
  const [userMenuOpenAt, setUserMenuOpenAt] = useState<string | null>(null)
  const [scrolled, setScrolled] = useState(false)

  const isMobileMenuOpen = mobileOpenAt === pathname
  const isUserMenuOpen = userMenuOpenAt === pathname

  const userMenuRef = useRef<HTMLDivElement>(null)
  const mobileMenuRef = useRef<HTMLDivElement>(null)
  const mobileMenuId = useId()
  const userMenuId = useId()

  const isSessionLoading = status === 'loading'
  const isAuthenticated = status === 'authenticated' && !!session?.user
  const userName = session?.user?.name ?? ''
  const userEmail = session?.user?.email ?? ''
  const firstName = userName.trim().split(/\s+/)[0] ?? ''

  const visibleLinks = NAV_LINKS.filter(
    (link) => !link.requiresAuth || isAuthenticated
  )
  const showBetCta =
    isAuthenticated && !!badge?.betsOpen && !isActivePath(pathname, '/betting')
  // The CTA already carries the countdown: never show both (they would not
  // fit next to the full desktop menu either).
  const showSeasonPill = !!badge && !showBetCta

  // ==========================================================================
  // EFFECTS (subscriptions only; state is set in callbacks)
  // ==========================================================================

  const closeMenus = useCallback(() => {
    setMobileOpenAt(null)
    setUserMenuOpenAt(null)
  }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!isMobileMenuOpen && !isUserMenuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isMobileMenuOpen, isUserMenuOpen, closeMenus])

  useEffect(() => {
    if (!isUserMenuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!userMenuRef.current?.contains(event.target as Node)) {
        setUserMenuOpenAt(null)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [isUserMenuOpen])

  // Trava o scroll da página com o menu mobile aberto. Só `body` não basta
  // no iOS Safari: trava também o elemento raiz, corta o "bounce"
  // (overscroll) e o backdrop recebe `touch-action: none`.
  useEffect(() => {
    if (!isMobileMenuOpen) return
    const { body, documentElement: root } = document
    const previous = {
      bodyOverflow: body.style.overflow,
      rootOverflow: root.style.overflow,
      rootOverscroll: root.style.overscrollBehavior,
    }
    body.style.overflow = 'hidden'
    root.style.overflow = 'hidden'
    root.style.overscrollBehavior = 'none'
    return () => {
      body.style.overflow = previous.bodyOverflow
      root.style.overflow = previous.rootOverflow
      root.style.overscrollBehavior = previous.rootOverscroll
    }
  }, [isMobileMenuOpen])

  // Leva o foco para dentro do menu ao abrir (leitores de tela e teclado).
  useEffect(() => {
    if (!isMobileMenuOpen) return
    const first = mobileMenuRef.current?.querySelector<HTMLElement>(
      'a[href], button:not([disabled])'
    )
    first?.focus({ preventScroll: true })
  }, [isMobileMenuOpen])

  // Fecha o menu mobile ao girar/redimensionar para desktop
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) closeMenus()
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [closeMenus])

  // ==========================================================================
  // HANDLERS
  // ==========================================================================

  const toggleMobileMenu = () =>
    setMobileOpenAt((prev) => (prev === pathname ? null : pathname))

  const toggleUserMenu = () =>
    setUserMenuOpenAt((prev) => (prev === pathname ? null : pathname))

  const handleLogout = () => {
    closeMenus()
    // Stop this device's notifications first (needs the session), so the
    // next person here does not get the previous user's.
    void disablePushOnSignOut().finally(() =>
      signOut({ callbackUrl: '/login' })
    )
  }

  // ==========================================================================
  // RENDER
  // ==========================================================================

  return (
    <header className="sticky top-0 z-50">
      <a
        href="#conteudo"
        className="sr-only rounded-lg bg-yellow-400 px-4 py-2 font-semibold text-primary-900 focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60]"
      >
        Pular para o conteúdo
      </a>

      {/* Backdrop for the mobile menu (sibling of <nav>: its backdrop-blur
          would otherwise turn `fixed` into nav-relative positioning). */}
      {isMobileMenuOpen && (
        <div
          aria-hidden
          onClick={closeMenus}
          className="fixed inset-0 touch-none bg-primary-900/50 backdrop-blur-[2px] animate-in fade-in duration-200 lg:hidden"
        />
      )}

      <div
        aria-hidden
        className="relative h-1 bg-gradient-to-r from-primary-400 via-yellow-400 to-primary-400"
      />

      <nav
        aria-label="Navegação principal"
        className={`relative border-b border-white/10 bg-primary-800/95 backdrop-blur-md transition-shadow duration-300 ${
          scrolled || isMobileMenuOpen ? 'shadow-lg shadow-black/25' : ''
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 md:h-[72px]">
          {/* Logo */}
          <Link
            href="/"
            onClick={closeMenus}
            aria-label={`Brazuerão ${year} — página inicial`}
            className="group flex shrink-0 items-center gap-2.5"
          >
            <span className="relative h-10 w-10 overflow-hidden rounded-xl bg-white/10 ring-1 ring-white/15 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105 md:h-11 md:w-11">
              <Image
                src="/logo.ico"
                alt=""
                fill
                priority
                sizes="44px"
                className="object-contain p-1"
              />
            </span>
            <span className="hidden flex-col leading-none sm:flex">
              <span className="text-lg font-extrabold tracking-tight text-white md:text-xl">
                Brazu<span className="text-primary-300">erão</span>
              </span>
              <span className="mt-1 w-fit rounded-full bg-yellow-400/15 px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-yellow-300">
                TEMPORADA {year}
              </span>
            </span>
          </Link>

          {/* Desktop links: never wrap; icons only from xl */}
          <ul className="ml-4 hidden items-center gap-1 lg:flex">
            {visibleLinks.map(({ href, label, icon: Icon }) => {
              const active = isActivePath(pathname, href)
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={closeMenus}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200 ${
                      active
                        ? 'bg-white/10 text-white'
                        : 'text-white/75 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`hidden h-4 w-4 xl:block ${active ? 'text-yellow-300' : ''}`}
                      aria-hidden
                    />
                    {label}
                    {active && (
                      <span
                        aria-hidden
                        className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-yellow-400"
                      />
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>

          {/* Right side */}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {showSeasonPill && badge && (
              <SeasonPill
                badge={badge}
                className="hidden md:inline-flex lg:hidden xl:inline-flex"
              />
            )}

            {showBetCta && badge && (
              <BetNowButton
                badge={badge}
                now={now}
                className="hidden sm:inline-flex"
              />
            )}

            {isSessionLoading ? (
              <span
                aria-hidden
                className="hidden h-9 w-9 animate-pulse rounded-full bg-white/10 lg:block"
              />
            ) : isAuthenticated ? (
              <div ref={userMenuRef} className="relative hidden lg:block">
                <button
                  type="button"
                  onClick={toggleUserMenu}
                  aria-expanded={isUserMenuOpen}
                  aria-controls={isUserMenuOpen ? userMenuId : undefined}
                  aria-label="Abrir menu da conta"
                  className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-white/10"
                >
                  <Avatar name={userName} />
                  <span className="hidden max-w-[7rem] truncate text-sm font-medium text-white xl:block">
                    {firstName}
                  </span>
                  <ChevronDown
                    aria-hidden
                    className={`h-4 w-4 text-white/70 transition-transform duration-200 ${
                      isUserMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isUserMenuOpen && (
                  <div
                    id={userMenuId}
                    className="absolute right-0 top-full mt-3 w-64 origin-top-right overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/5 animate-in fade-in zoom-in-95 duration-150"
                  >
                    <div className="flex items-center gap-3 bg-gradient-to-br from-primary-700 to-primary-900 px-4 py-4">
                      <Avatar name={userName} size="lg" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {userName}
                        </p>
                        <p className="truncate text-xs text-primary-100">
                          {userEmail}
                        </p>
                      </div>
                    </div>

                    <div className="py-1">
                      {USER_MENU_LINKS.map(({ href, label, icon: Icon }) => {
                        const active = isActivePath(pathname, href)
                        return (
                          <Link
                            key={href}
                            href={href}
                            onClick={closeMenus}
                            aria-current={active ? 'page' : undefined}
                            className={`flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                              active
                                ? 'bg-primary-50/50 font-semibold text-primary-800'
                                : 'text-gray-700 hover:bg-primary-50/40 hover:text-primary-800'
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden />
                            {label}
                          </Link>
                        )
                      })}
                    </div>

                    <div className="border-t border-gray-100 py-1">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-red-600 transition-colors hover:bg-red-50"
                      >
                        <LogOut className="h-4 w-4" aria-hidden />
                        Sair
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden items-center gap-2 lg:flex">
                <Link
                  href="/login"
                  className="whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                >
                  Entrar
                </Link>
                <Link href="/register" className={`inline-flex ${GOLD_BUTTON}`}>
                  Criar conta
                </Link>
              </div>
            )}

            {/* Mobile toggle */}
            <button
              type="button"
              onClick={toggleMobileMenu}
              aria-expanded={isMobileMenuOpen}
              aria-controls={isMobileMenuOpen ? mobileMenuId : undefined}
              aria-label={isMobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
              className="-mr-1.5 inline-flex h-11 w-11 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10 lg:hidden"
            >
              {isMobileMenuOpen ? (
                <X className="h-6 w-6" aria-hidden />
              ) : (
                <Menu className="h-6 w-6" aria-hidden />
              )}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {isMobileMenuOpen && (
          <div
            id={mobileMenuId}
            ref={mobileMenuRef}
            className="border-t border-white/10 animate-in fade-in slide-in-from-top-2 duration-200 lg:hidden"
          >
            <div className="mx-auto max-h-[calc(100dvh-4.25rem)] max-w-7xl space-y-4 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6">
              {badge && <MobileSeasonCard badge={badge} year={year} />}

              {showBetCta && badge && (
                <BetNowButton
                  badge={badge}
                  now={now}
                  onClick={closeMenus}
                  className="flex min-h-12 w-full"
                />
              )}

              <ul className="grid grid-cols-2 gap-2">
                {visibleLinks.map(({ href, label, icon: Icon }) => {
                  const active = isActivePath(pathname, href)
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={closeMenus}
                        aria-current={active ? 'page' : undefined}
                        className={`flex h-full flex-col items-start gap-2 rounded-xl border px-4 py-3 text-sm font-medium text-white transition-colors ${
                          active
                            ? 'border-yellow-400/40 bg-white/10'
                            : 'border-white/10 bg-white/5 hover:bg-white/10'
                        }`}
                      >
                        <Icon
                          aria-hidden
                          className={`h-5 w-5 ${active ? 'text-yellow-300' : 'text-primary-300'}`}
                        />
                        {label}
                      </Link>
                    </li>
                  )
                })}
              </ul>

              {isAuthenticated ? (
                <div className="rounded-xl border border-white/10 bg-white/5 p-2">
                  <div className="flex items-center gap-3 px-2 py-2">
                    <Avatar name={userName} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {userName}
                      </p>
                      <p className="truncate text-xs text-primary-100/80">
                        {userEmail}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/user/profile"
                    onClick={closeMenus}
                    aria-current={
                      isActivePath(pathname, '/user/profile')
                        ? 'page'
                        : undefined
                    }
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-white transition-colors hover:bg-white/10"
                  >
                    <User className="h-4 w-4" aria-hidden />
                    Meu perfil
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-red-300 transition-colors hover:bg-red-500/15"
                  >
                    <LogOut className="h-4 w-4" aria-hidden />
                    Sair
                  </button>
                </div>
              ) : (
                !isSessionLoading && (
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href="/login"
                      onClick={closeMenus}
                      className="rounded-lg border border-white/20 px-4 py-3 text-center text-sm font-medium text-white transition-colors hover:bg-white/10"
                    >
                      Entrar
                    </Link>
                    <Link
                      href="/register"
                      onClick={closeMenus}
                      className={`flex min-h-12 ${GOLD_BUTTON}`}
                    >
                      Criar conta
                    </Link>
                  </div>
                )
              )}
            </div>
          </div>
        )}
      </nav>
    </header>
  )
}
