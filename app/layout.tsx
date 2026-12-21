import {
  effectiveSeasonStatus,
  getActiveSeason,
  getActiveSeasonYear,
} from '@/lib/season'
import { type ActiveSeasonAPIResponse } from '@/types/api'
import type { Metadata, Viewport } from 'next'
import './globals.css'
import { Providers } from './providers'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#082123',
}

// Pages are prerendered; re-resolve the active season (title and the
// season handed to the client) every 5 minutes, so a rollover or a status
// change shows up without a redeploy. The client refreshes it anyway.
export const revalidate = 300

/** Root element tag (renders exactly the same as writing the tag inline). */
const Html = 'html'

/**
 * Active season for the client, read here so pages do not wait for a
 * /api/seasons/active round trip. Read-only: opening a due season stays in
 * the API route (the client still calls it in the background).
 */
async function getInitialSeason(): Promise<ActiveSeasonAPIResponse | null> {
  try {
    const season = await getActiveSeason()
    if (!season) return null
    return {
      year: season.year,
      status: effectiveSeasonStatus(season, new Date()),
      betsCloseAt: new Date(season.betsCloseAt).toISOString(),
    }
  } catch (error) {
    console.error('Failed to resolve active season for the layout:', error)
    return null
  }
}

export async function generateMetadata(): Promise<Metadata> {
  let year = new Date().getFullYear()
  try {
    year = await getActiveSeasonYear()
  } catch (error) {
    console.error('Failed to resolve active season for metadata:', error)
  }

  return {
    title: `Brazuerão Apostas - ${year}`,
    description: `Bolão da classificação final do Brasileirão Série A ${year}`,
    applicationName: 'Brazuerão',
    appleWebApp: {
      capable: true,
      title: 'Brazuerão',
      statusBarStyle: 'black-translucent',
    },
    // iOS turns scores, dates and positions into phone/address links.
    formatDetection: {
      telephone: false,
      email: false,
      address: false,
    },
    icons: { apple: '/pwa-icon/180' },
  }
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const initialSeason = await getInitialSeason()

  return (
    // pt-BR: the content is Portuguese. With "en", mobile Chrome offered to
    // translate every page and screen readers used the wrong voice.
    <Html
      lang="pt-BR"
      suppressHydrationWarning
      data-lt-installed="true"
      data-scroll-behavior="smooth"
      className="bg-white"
    >
      <body suppressHydrationWarning>
        <Providers initialSeason={initialSeason}>{children}</Providers>
      </body>
    </Html>
  )
}
