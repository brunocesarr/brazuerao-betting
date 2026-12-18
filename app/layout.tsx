import { getActiveSeasonYear } from '@/lib/season'
import type { Metadata, Viewport } from 'next'
import './globals.css'
import { Providers } from './providers'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#082123',
}

// Pages are prerendered; re-resolve the active season (title) hourly so a
// rollover shows up without a redeploy.
export const revalidate = 3600

export async function generateMetadata(): Promise<Metadata> {
  let year = new Date().getFullYear()
  try {
    year = await getActiveSeasonYear()
  } catch (error) {
    console.error('Failed to resolve active season for metadata:', error)
  }

  return {
    title: `Brazuerao Apostas - ${year}`,
    description: `Bet on the final standings of Brasileirão Serie A ${year}`,
    applicationName: 'Brazuerão',
    appleWebApp: {
      capable: true,
      title: 'Brazuerão',
      statusBarStyle: 'black-translucent',
    },
    icons: { apple: '/pwa-icon/180' },
  }
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-lt-installed="true"
      data-scroll-behavior="smooth"
      className="bg-white"
    >
      <body suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
