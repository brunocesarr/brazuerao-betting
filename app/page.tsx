import HomeContent from '@/components/home/HomeContent'
import { getActiveSeasonTable } from '@/lib/active-standings'

// The table is part of the HTML: regenerated at most every 5 minutes (same
// window as the scraper's shared cache and the API's s-maxage).
export const revalidate = 300

/**
 * Home, rendered on the server: the Brasileirão table arrives inside the
 * HTML (no skeleton, no client request). Session- and time-dependent parts
 * (hero, countdown, "my groups") stay in HomeContent on the client.
 */
export default async function Home() {
  const standings = await getActiveSeasonTable().catch((error) => {
    // The client fetches the table itself when this is null.
    console.error('[home] Failed to load standings on the server:', error)
    return null
  })

  return <HomeContent initialStandings={standings} />
}
