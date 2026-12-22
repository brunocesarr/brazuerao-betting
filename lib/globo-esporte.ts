/* eslint-disable @typescript-eslint/no-explicit-any */
import { sendOpsAlert } from '@/lib/ops-alert'
import { type TeamPositionAPIResponse } from '@/types/api'
import { isPreseasonTable } from '@/utils/standings-table.utils'
import { normalizeTeamName } from '@/utils/team-name.utils'
import axios from 'axios'

const URL_BASE_GLOBOESPORTE = 'https://ge.globo.com'
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

/**
 * Cache layers, fastest first:
 * - local (per instance): short, avoids a cache round trip per request;
 * - shared (Next.js Data Cache): one scrape every few minutes for ALL
 *   serverless instances, so a traffic spike does not multiply requests;
 * - persisted (StandingsSnapshot table): last good table, read ONLY when a
 *   scrape fails on an instance with no local cache (cold start).
 */
const LOCAL_CACHE_TTL_MS = 60 * 1000
const SHARED_CACHE_REVALIDATE_SECONDS = 5 * 60
// v2: entries carry the time of the scrape (see SharedEntry).
const SHARED_CACHE_KEY = ['globo-esporte', 'brasileirao-serie-a', 'v2']
/**
 * A shared entry older than this means its background revalidation keeps
 * failing (Next.js serves the stale value and only logs the error). Past
 * it the source is scraped directly, so the failure surfaces (alert) and
 * the bounded fallbacks below apply, instead of an old table forever.
 */
const SHARED_CACHE_MAX_STALE_MS = 30 * 60 * 1000
export const GLOBO_STANDINGS_CACHE_TAG = 'globo-standings'

/** Older persisted tables are not served: better an error than a lie. */
const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** Sanity bounds for a league table (Série A has 20 teams). */
const MIN_TEAMS = 2
const MAX_TEAMS = 30

/**
 * Matches the JSON assigned to `classificacao` in the page script.
 * `[\s\S]*?` instead of `.*?` + the `s` flag: same behaviour (spans line
 * breaks) without requiring an ES2018 compile target.
 */
const CLASSIFICACAO_REGEX = /const\s+classificacao\s*=\s*({[\s\S]*?});/

const client = axios.create({
  baseURL: URL_BASE_GLOBOESPORTE,
  timeout: 15_000,
  maxRedirects: 5,
  headers: {
    Accept: 'text/html,application/xhtml+xml',
    'User-Agent': USER_AGENT,
    'sec-ch-ua':
      '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
  },
})

/** A table and when it was actually scraped from the source. */
type ScrapedTable = { data: TeamPositionAPIResponse[]; scrapedAt: number }

/** `fetchedAt`: when this instance stored it (local TTL). */
let cache: (ScrapedTable & { fetchedAt: number }) | null = null
let inFlight: Promise<ScrapedTable> | null = null

type Scraper = () => Promise<ScrapedTable>
let sharedScraper: Promise<Scraper | null> | null = null

type SnapshotStore = typeof import('@/lib/standings-snapshot')
let snapshotStore: Promise<SnapshotStore | null> | null = null

const copy = (table: TeamPositionAPIResponse[]) =>
  table.map((team) => ({ ...team }))

const layoutError = (detail: string) =>
  new Error(
    `[globo-esporte] ${detail}. O layout da página pode ter mudado; ` +
      'use o fechamento manual com `standings` se precisar.'
  )

/**
 * True when `sorted` (positions in ascending order) is a ranking with ties:
 * it starts at 1 and every value either repeats the previous one (a tie) or
 * is where the next group must start.
 */
const followsRanking = (
  sorted: number[],
  nextGroupStart: (index: number, previous: number) => number
) =>
  sorted[0] === 1 &&
  sorted.every(
    (position, index) =>
      index === 0 ||
      position === sorted[index - 1] ||
      position === nextGroupStart(index, sorted[index - 1])
  )

/**
 * The source gives fully tied teams the same position: everybody is 1st
 * before the league starts, and 0-0 draws tie teams in the first rounds.
 * When the positions are a consistent ranking with ties (competition
 * 1,1,3 or dense 1,1,2), the page order breaks the ties and positions are
 * re-numbered 1..n. Anything else is returned untouched, so validateTable
 * still reports it as a layout problem.
 */
function resolveTiedPositions(
  table: TeamPositionAPIResponse[]
): TeamPositionAPIResponse[] {
  const n = table.length
  const inRange = table.every(
    (team) =>
      Number.isInteger(team.position) &&
      team.position >= 1 &&
      team.position <= n
  )
  if (!inRange) return table
  if (new Set(table.map((team) => team.position)).size === n) return table

  // Stable: inside a tie, keep the order the page shows.
  const ordered = table
    .map((team, index) => ({ team, index }))
    .sort((a, b) => a.team.position - b.team.position || a.index - b.index)
    .map(({ team }) => team)
  const sorted = ordered.map((team) => team.position)

  const isCompetition = followsRanking(sorted, (index) => index + 1)
  const isDense = followsRanking(sorted, (_, previous) => previous + 1)
  if (!isCompetition && !isDense) return table

  return ordered.map((team, index) => ({ ...team, position: index + 1 }))
}

/** Throws when the scraped table is not a plausible league table. */
export function validateTable(table: TeamPositionAPIResponse[]) {
  const problems: string[] = []
  const n = table.length

  if (n < MIN_TEAMS || n > MAX_TEAMS) {
    problems.push(`${n} times (esperado entre ${MIN_TEAMS} e ${MAX_TEAMS})`)
  }

  const positions = new Set<number>()
  const names = new Set<string>()

  table.forEach((team, index) => {
    const where = `linha ${index + 1}`
    if (
      !Number.isInteger(team.position) ||
      team.position < 1 ||
      team.position > n
    ) {
      problems.push(`${where}: posição inválida (${team.position})`)
    } else if (positions.has(team.position)) {
      problems.push(`${where}: posição ${team.position} repetida`)
    } else {
      positions.add(team.position)
    }

    if (!Number.isInteger(team.played) || team.played < 0) {
      problems.push(`${where}: jogos inválido (${team.played})`)
    }

    const key = normalizeTeamName(team.name)
    if (!key) {
      problems.push(`${where}: nome vazio`)
    } else if (names.has(key)) {
      problems.push(`${where}: time "${team.name}" repetido`)
    } else {
      names.add(key)
    }
  })

  if (problems.length > 0) {
    throw layoutError(
      `Tabela inconsistente: ${problems.slice(0, 5).join('; ')}`
    )
  }
}

/**
 * Extracts and validates the league table from the Globo Esporte page HTML.
 * Ties (pre-season table, early rounds) are resolved in the page order.
 * Exported for tests.
 */
export function parseGloboStandings(html: string): TeamPositionAPIResponse[] {
  const match = CLASSIFICACAO_REGEX.exec(html)
  if (!match) throw layoutError('Não foi possível encontrar a tabela')

  let parsed: unknown
  try {
    parsed = JSON.parse(match[1])
  } catch {
    throw layoutError('O JSON da tabela é inválido')
  }

  const classificacao = (parsed as { classificacao?: unknown } | null)
    ?.classificacao
  if (!Array.isArray(classificacao) || classificacao.length === 0) {
    throw layoutError('Tabela de classificação vazia ou em formato inesperado')
  }

  const rows: TeamPositionAPIResponse[] = classificacao.map((team: any) => ({
    position: Number(team?.ordem),
    played: Number(team?.jogos),
    name: String(team?.nome_popular ?? '').trim(),
    shield: typeof team?.escudo === 'string' ? team.escudo : undefined,
  }))

  const table = resolveTiedPositions(rows)
  validateTable(table)
  return table
}

/**
 * Persisted snapshot store. Only exists inside the Next.js server runtime:
 * scripts and tests never touch the database through this module. Loaded
 * lazily so Prisma is not pulled into other contexts.
 */
function getSnapshotStore(): Promise<SnapshotStore | null> {
  if (!process.env.NEXT_RUNTIME) return Promise.resolve(null)

  if (!snapshotStore) {
    snapshotStore = import('@/lib/standings-snapshot').catch((error) => {
      console.warn('[globo-esporte] snapshot store unavailable', error)
      return null
    })
  }
  return snapshotStore
}

/** Best effort: a failed write must never break a successful scrape. */
async function persistSnapshot(table: TeamPositionAPIResponse[]) {
  try {
    const store = await getSnapshotStore()
    await store?.saveStandingsSnapshot(table)
  } catch (error) {
    console.warn('[globo-esporte] could not persist snapshot', error)
  }
}

/** Last good table from the database, if recent and still plausible. */
async function readSnapshot(): Promise<{
  data: TeamPositionAPIResponse[]
  fetchedAt: Date
} | null> {
  try {
    const store = await getSnapshotStore()
    const snapshot = await store?.loadStandingsSnapshot()
    if (!snapshot) return null

    if (Date.now() - snapshot.fetchedAt.getTime() > SNAPSHOT_MAX_AGE_MS) {
      console.warn(
        '[globo-esporte] persisted snapshot too old, not serving it',
        snapshot.fetchedAt.toISOString()
      )
      return null
    }

    validateTable(snapshot.data)
    return snapshot
  } catch (error) {
    console.warn('[globo-esporte] could not read persisted snapshot', error)
    return null
  }
}

async function scrapeStandings(): Promise<TeamPositionAPIResponse[]> {
  const { data } = await client.get<string>('/futebol/brasileirao-serie-a/', {
    responseType: 'text',
  })
  const table = parseGloboStandings(data)
  // Runs only on a real scrape (the shared cache skips this function).
  // A pre-season table (0 games) is never persisted: it is worthless as a
  // fallback and would overwrite the previous season's final table, which
  // may still be needed to close that season manually.
  if (!isPreseasonTable(table)) await persistSnapshot(table)
  return table
}

/**
 * Cross-instance cache through the Next.js Data Cache. Only exists inside
 * the Next.js server runtime: scripts and tests scrape directly. Loaded
 * lazily so this module never pulls `next/cache` into other contexts.
 * Errors are never cached, so a broken scrape is retried on the next call.
 */
function getSharedScraper(): Promise<Scraper | null> {
  if (!process.env.NEXT_RUNTIME) return Promise.resolve(null)

  if (!sharedScraper) {
    sharedScraper = import('next/cache')
      .then(
        ({ unstable_cache }) =>
          unstable_cache(scrapeWithTime, SHARED_CACHE_KEY, {
            revalidate: SHARED_CACHE_REVALIDATE_SECONDS,
            tags: [GLOBO_STANDINGS_CACHE_TAG],
          }) as Scraper
      )
      .catch((error) => {
        console.warn(
          '[globo-esporte] shared cache unavailable, scraping directly',
          error
        )
        return null
      })
  }
  return sharedScraper
}

async function scrapeWithTime(): Promise<ScrapedTable> {
  return { data: await scrapeStandings(), scrapedAt: Date.now() }
}

async function readThroughSharedCache(): Promise<ScrapedTable> {
  const shared = await getSharedScraper()
  if (!shared) return scrapeWithTime()

  const entry = await shared()
  if (
    !entry ||
    !Array.isArray(entry.data) ||
    Date.now() - entry.scrapedAt > SHARED_CACHE_MAX_STALE_MS
  ) {
    console.warn(
      '[globo-esporte] shared cache entry too old, scraping directly'
    )
    return scrapeWithTime()
  }
  return entry
}

/**
 * Scrapes the CURRENT Brasileirão Série A table from Globo Esporte.
 * Globo only exposes the live season; historical tables must come from the
 * frozen `Season.finalStandings`.
 *
 * Reads go through the local cache, then the shared cache, then the source;
 * concurrent calls on one instance share one request. On failure, live
 * views fall back to the local stale table, then to the persisted snapshot.
 * Pass `fresh: true` to bypass every cache and every fallback (season
 * close, health check).
 */
export async function fetchGloboStandings({
  fresh = false,
}: { fresh?: boolean } = {}): Promise<TeamPositionAPIResponse[]> {
  if (!fresh && cache && Date.now() - cache.fetchedAt < LOCAL_CACHE_TTL_MS) {
    return copy(cache.data)
  }
  if (!fresh && inFlight) return copy((await inFlight).data)

  const request = (fresh ? scrapeWithTime() : readThroughSharedCache())
    .then((table) => {
      cache = { ...table, fetchedAt: Date.now() }
      return table
    })
    .finally(() => {
      if (inFlight === request) inFlight = null
    })

  if (!fresh) inFlight = request

  try {
    return copy((await request).data)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    await sendOpsAlert(
      'globo-esporte-scrape',
      `Falha ao raspar a tabela do GE${fresh ? ' (leitura fresh: fechamento/health check)' : ''}: ${detail}`
    )

    // Stale data beats an error page for live views; never for a close.
    // Bounded like the persisted snapshot: better an error than a lie.
    if (
      !fresh &&
      cache &&
      Date.now() - cache.scrapedAt <= SNAPSHOT_MAX_AGE_MS
    ) {
      console.warn('[globo-esporte] scrape failed, serving stale table', error)
      return copy(cache.data)
    }

    if (!fresh) {
      const snapshot = await readSnapshot()
      if (snapshot) {
        console.warn(
          '[globo-esporte] scrape failed on cold instance, serving persisted table from',
          snapshot.fetchedAt.toISOString()
        )
        // Retry the source after the local TTL instead of hitting the DB per request.
        cache = {
          data: snapshot.data,
          scrapedAt: snapshot.fetchedAt.getTime(),
          fetchedAt: Date.now(),
        }
        return copy(snapshot.data)
      }
    }

    throw error
  }
}
