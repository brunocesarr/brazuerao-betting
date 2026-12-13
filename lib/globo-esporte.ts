/* eslint-disable @typescript-eslint/no-explicit-any */
import { TeamPositionAPIResponse } from '@/types/api'
import { normalizeTeamName } from '@/utils/team-name.utils'
import axios from 'axios'

const URL_BASE_GLOBOESPORTE = 'https://ge.globo.com'
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

/**
 * Two cache layers:
 * - shared (Next.js Data Cache): one scrape every few minutes for ALL
 *   serverless instances, so a traffic spike does not multiply requests;
 * - local (per instance): short, avoids a cache round trip per request.
 */
const LOCAL_CACHE_TTL_MS = 60 * 1000
const SHARED_CACHE_REVALIDATE_SECONDS = 5 * 60
const SHARED_CACHE_KEY = ['globo-esporte', 'brasileirao-serie-a', 'v1']
export const GLOBO_STANDINGS_CACHE_TAG = 'globo-standings'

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

let cache: { data: TeamPositionAPIResponse[]; fetchedAt: number } | null = null
let inFlight: Promise<TeamPositionAPIResponse[]> | null = null

type Scraper = () => Promise<TeamPositionAPIResponse[]>
let sharedScraper: Promise<Scraper | null> | null = null

const copy = (table: TeamPositionAPIResponse[]) =>
  table.map((team) => ({ ...team }))

const layoutError = (detail: string) =>
  new Error(
    `[globo-esporte] ${detail}. O layout da página pode ter mudado; ` +
      'use o fechamento manual com `standings` se precisar.'
  )

/** Throws when the scraped table is not a plausible league table. */
function validateTable(table: TeamPositionAPIResponse[]) {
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

  const table: TeamPositionAPIResponse[] = classificacao.map((team: any) => ({
    position: Number(team?.ordem),
    played: Number(team?.jogos),
    name: String(team?.nome_popular ?? '').trim(),
    shield: typeof team?.escudo === 'string' ? team.escudo : undefined,
  }))

  validateTable(table)
  return table
}

async function scrapeStandings(): Promise<TeamPositionAPIResponse[]> {
  const { data } = await client.get<string>('/futebol/brasileirao-serie-a/', {
    responseType: 'text',
  })
  return parseGloboStandings(data)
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
          unstable_cache(scrapeStandings, SHARED_CACHE_KEY, {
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

async function readThroughSharedCache(): Promise<TeamPositionAPIResponse[]> {
  const shared = await getSharedScraper()
  return shared ? shared() : scrapeStandings()
}

/**
 * Scrapes the CURRENT Brasileirão Série A table from Globo Esporte.
 * Globo only exposes the live season; historical tables must come from the
 * frozen `Season.finalStandings`.
 *
 * Reads go through the local cache, then the shared cache, then the source;
 * concurrent calls on one instance share one request. Pass `fresh: true` to
 * bypass every cache (season close, health check).
 */
export async function fetchGloboStandings({
  fresh = false,
}: { fresh?: boolean } = {}): Promise<TeamPositionAPIResponse[]> {
  if (!fresh && cache && Date.now() - cache.fetchedAt < LOCAL_CACHE_TTL_MS) {
    return copy(cache.data)
  }
  if (!fresh && inFlight) return copy(await inFlight)

  const request = (fresh ? scrapeStandings() : readThroughSharedCache())
    .then((data) => {
      cache = { data, fetchedAt: Date.now() }
      return data
    })
    .finally(() => {
      if (inFlight === request) inFlight = null
    })

  if (!fresh) inFlight = request

  try {
    return copy(await request)
  } catch (error) {
    // Stale data beats an error page for live views; never for a close.
    if (!fresh && cache) {
      console.warn('[globo-esporte] scrape failed, serving stale table', error)
      return copy(cache.data)
    }
    throw error
  }
}
