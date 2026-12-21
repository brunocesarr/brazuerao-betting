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

/** Root element tag (renders exactly the same as writing the tag inline). */
const Html = 'html'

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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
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
        <Providers>{children}</Providers>
      </body>
    </Html>
  )
}
