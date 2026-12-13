/* eslint-disable @typescript-eslint/no-explicit-any */
import { TeamPositionAPIResponse } from '@/types/api'
import axios from 'axios'

const URL_BASE_GLOBOESPORTE = 'https://ge.globo.com'
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

/** Live table is reused for a few minutes to avoid hammering the source. */
const CACHE_TTL_MS = 5 * 60 * 1000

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

const copy = (table: TeamPositionAPIResponse[]) =>
  table.map((team) => ({ ...team }))

async function scrapeStandings(): Promise<TeamPositionAPIResponse[]> {
  const { data } = await client.get<string>('/futebol/brasileirao-serie-a/', {
    responseType: 'text',
  })

  const match = CLASSIFICACAO_REGEX.exec(data)
  if (!match) throw new Error('Não foi possível encontrar a tabela')

  const { classificacao } = JSON.parse(match[1])
  if (!Array.isArray(classificacao) || classificacao.length === 0) {
    throw new Error('Tabela de classificação vazia ou em formato inesperado')
  }

  return classificacao.map((team: any) => ({
    position: Number(team.ordem),
    played: Number(team.jogos),
    name: String(team.nome_popular),
    shield: team.escudo,
  }))
}

/**
 * Scrapes the CURRENT Brasileirão Série A table from Globo Esporte.
 * Globo only exposes the live season; historical tables must come from the
 * frozen `Season.finalStandings`.
 *
 * Results are cached in memory for a few minutes and concurrent calls share
 * one request. Pass `fresh: true` to bypass the cache (season close).
 */
export async function fetchGloboStandings({
  fresh = false,
}: { fresh?: boolean } = {}): Promise<TeamPositionAPIResponse[]> {
  if (!fresh && cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return copy(cache.data)
  }
  if (!fresh && inFlight) return copy(await inFlight)

  const request = scrapeStandings()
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
