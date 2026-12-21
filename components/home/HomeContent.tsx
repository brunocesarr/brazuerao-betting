'use client'

import FinalCta from '@/components/home/FinalCta'
import { getHomePhase } from '@/components/home/home-phase'
import HomeHero from '@/components/home/HomeHero'
import HowItWorks from '@/components/home/HowItWorks'
import LiveStandings from '@/components/home/LiveStandings'
import MyGroupsSnapshot from '@/components/home/MyGroupsSnapshot'
import WhatsNew from '@/components/home/WhatsNew'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { type ActiveSeasonStandings } from '@/services/standings.service'
import { useSession } from 'next-auth/react'
import { useCallback, useState } from 'react'

interface HomeContentProps {
  /** Table rendered on the server; null makes LiveStandings fetch it. */
  initialStandings: ActiveSeasonStandings | null
}

/**
 * Client part of the home page. The season is known right after hydration
 * (it comes from the server), so the hero no longer waits for a request.
 */
export default function HomeContent({ initialStandings }: HomeContentProps) {
  const { status, data: session } = useSession()
  const { season, year, betsCloseAt, isLoading } = useSeason()

  // Re-evaluated when the countdown hits zero, so the page switches from
  // "bets open" to "live" without a reload.
  const [now, setNow] = useState(() => Date.now())
  const handleBetsClosed = useCallback(() => setNow(Date.now()), [])

  const isAuthenticated = status === 'authenticated'
  const userId = session?.user?.id
  const phase = getHomePhase({ isLoading, season, betsCloseAt, now })
  const canBet = phase === 'open'
  const betHref = isAuthenticated ? '/betting' : '/register'

  return (
    <div className="min-h-screen bg-[#1a1a1a] text-white">
      <HomeHero
        phase={phase}
        year={year}
        betsCloseAt={betsCloseAt}
        isAuthenticated={isAuthenticated}
        userName={session?.user?.name}
        onBetsClosed={handleBetsClosed}
      />

      <LiveStandings
        activeYear={year}
        initialStandings={initialStandings}
        ctaHref={canBet ? betHref : '/leaderboard'}
        ctaLabel={
          canBet
            ? 'Acha que sabe como termina? Monte sua tabela'
            : 'Veja quem está na frente nos grupos'
        }
      />

      {isAuthenticated && userId && !isLoading && (
        <MyGroupsSnapshot userId={userId} year={year} canBet={canBet} />
      )}

      <HowItWorks />
      <WhatsNew />
      <FinalCta isAuthenticated={isAuthenticated} />
    </div>
  )
}
