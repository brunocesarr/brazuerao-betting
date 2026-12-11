/* eslint-disable @typescript-eslint/no-explicit-any */
import { TeamPositionAPIResponse } from '@/types/api'
import axios from 'axios'

const URL_BASE_GLOBOESPORTE = 'http://globoesporte.globo.com'
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

const client = axios.create({
  baseURL: URL_BASE_GLOBOESPORTE,
  headers: {
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
    'sec-ch-ua':
      '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
  },
})

/**
 * Scrapes the CURRENT Brasileirão Série A table from Globo Esporte.
 * Globo only exposes the live season; historical tables must come from the
 * frozen `Season.finalStandings`.
 */
export async function fetchGloboStandings(): Promise<
  TeamPositionAPIResponse[]
> {
  const { data } = await client.get('/futebol/brasileirao-serie-a', {
    responseType: 'document',
  })

  const match = /const\s+classificacao\s+=\s+({.*?});/.exec(data)
  if (!match) throw new Error('Não foi possível encontrar a tabela')

  const { classificacao } = JSON.parse(match[1])

  return classificacao.map((team: any) => ({
    position: team.ordem,
    played: team.jogos,
    name: team.nome_popular,
    shield: team.escudo,
  }))
}
