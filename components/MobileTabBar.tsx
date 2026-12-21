'use client'

import { useSeason } from '@/lib/contexts/SeasonContext'
import { useNow } from '@/lib/hooks/useNow'
import { cn } from '@/lib/utils'
import { getSeasonBadge } from '@/utils/season-status.utils'
import {
  BookOpen,
  Home,
  ListOrdered,
  LogIn,
  Trophy,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

interface TabItem {
  href: string
  label: string
  icon: LucideIcon
  /** Raised gold button in the middle (main action). */
  primary?: boolean
}

/** Form pages: the bar would sit on top of the keyboard. */
const HIDDEN_ON = ['/login', '/register', '/forgot-password', '/reset-password']

const HOME: TabItem = { href: '/', label: 'Início', icon: Home }
const RANKING: TabItem = {
  href: '/leaderboard',
  label: 'Ranking',
  icon: Trophy,
}
const RULES: TabItem = { href: '/rules', label: 'Regras', icon: BookOpen }

const LOADING_TABS: TabItem[] = [HOME, RANKING, RULES]
const GUEST_TABS: TabItem[] = [
  HOME,
  RANKING,
  RULES,
  { href: '/login', label: 'Entrar', icon: LogIn },
]
const AUTH_TABS: TabItem[] = [
  HOME,
  RANKING,
  { href: '/betting', label: 'Apostar', icon: ListOrdered, primary: true },
  { href: '/user/groups', label: 'Grupos', icon: Users },
  { href: '/user/profile', label: 'Perfil', icon: User },
]

const GRID_COLS: Record<number, string> = {
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
}

const isActivePath = (pathname: string, href: string) =>
  href === '/'
    ? pathname === '/'
    : pathname === href || pathname.startsWith(`${href}/`)

/**
 * Bottom navigation for phones (hidden from lg). Every main page is one
 * thumb tap away; the hamburger menu stays for secondary items.
 * Renders a spacer too, so the footer/content never hide behind it.
 */
export default function MobileTabBar() {
  const pathname = usePathname() ?? '/'
  const { status } = useSession()
  const { season } = useSeason()
  const now = useNow(30_000)
  const badge = getSeasonBadge(season, now)

  if (HIDDEN_ON.some((path) => isActivePath(pathname, path))) return null

  const tabs =
    status === 'loading'
      ? LOADING_TABS
      : status === 'authenticated'
        ? AUTH_TABS
        : GUEST_TABS

  const betsOpen = !!badge?.betsOpen
  const urgent = badge?.tone === 'urgent'

  return (
    <>
      <div
        aria-hidden
        className="h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 lg:hidden"
      />
      <nav
        aria-label="Navegação rápida"
        className="bg-primary-800/95 fixed inset-x-0 bottom-0 z-40 border-t border-white/10 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <ul
          className={cn(
            'mx-auto grid h-16 max-w-lg',
            GRID_COLS[tabs.length] ?? 'grid-cols-5'
          )}
        >
          {tabs.map(({ href, label, icon: Icon, primary }) => {
            const active = isActivePath(pathname, href)

            if (primary) {
              return (
                <li key={href} className="flex justify-center">
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    aria-label={betsOpen ? `${label} (apostas abertas)` : label}
                    className="flex flex-col items-center justify-end gap-1 pb-1.5 text-[11px] font-semibold text-yellow-300"
                  >
                    <span
                      className={cn(
                        'text-primary-900 relative -mt-6 grid h-12 w-12 place-items-center rounded-2xl bg-yellow-400 shadow-lg shadow-black/40 ring-4 ring-[#082123] transition-transform active:scale-95',
                        active && 'bg-yellow-300'
                      )}
                    >
                      <Icon className="h-6 w-6" aria-hidden />
                      {betsOpen && !active && (
                        <span
                          aria-hidden
                          className="absolute -top-1 -right-1 flex h-3 w-3"
                        >
                          {urgent && (
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                          )}
                          <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500 ring-2 ring-[#082123]" />
                        </span>
                      )}
                    </span>
                    {label}
                  </Link>
                </li>
              )
            }

            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                    active
                      ? 'text-yellow-300'
                      : 'text-white/70 active:text-white'
                  )}
                >
                  {active && (
                    <span
                      aria-hidden
                      className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-yellow-400"
                    />
                  )}
                  <Icon className="h-5 w-5" aria-hidden />
                  {label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}
