import { calculateScore } from '@/services/scoring.service'
import { type SeasonRuleAPIResponse } from '@/types/api'
import { rankLeaderboard } from '@/utils/ranking.utils'
import {
  countMovedTeams,
  simulateRanking,
  tableFromOrder,
} from '@/utils/simulator.utils'
import { describe, expect, it } from 'vitest'
import { buildTable, defaultRules, TEAM_NAMES } from './fixtures'

const rules = defaultRules() as unknown as SeasonRuleAPIResponse[]
const real = buildTable()
const swap = (names: string[], i: number, j: number) => {
  const copy = [...names]
  ;[copy[i], copy[j]] = [copy[j], copy[i]]
  return copy
}

// ana bet the real table; bia swapped the top two.
const entries = [
  { userId: 'ana', username: 'ana', predictions: [...TEAM_NAMES] },
  { userId: 'bia', username: 'bia', predictions: swap(TEAM_NAMES, 0, 1) },
  { userId: 'caio', username: 'caio', predictions: [] },
]

describe('tableFromOrder', () => {
  it('reordena e renumera, mantendo os dados de cada time', () => {
    const table = tableFromOrder(
      real.map((team) => ({ ...team, shield: `s-${team.name}` })),
      ['Palmeiras', 'Flamengo']
    )
    expect(table).toHaveLength(20)
    expect(table[0]).toMatchObject({
      name: 'Palmeiras',
      position: 1,
      shield: 's-Palmeiras',
    })
    expect(table[1]).toMatchObject({ name: 'Flamengo', position: 2 })
    // Teams left out keep their relative order below.
    expect(table[2]).toMatchObject({ name: 'Cruzeiro', position: 3 })
  })

  it('ignora nomes fora da tabela e repetidos', () => {
    const table = tableFromOrder(real, ['Xablau', 'Sport', 'Sport'])
    expect(table.map((team) => team.name)).toEqual([
      'Sport',
      ...TEAM_NAMES.slice(0, -1),
    ])
  })
})

describe('simulateRanking', () => {
  it('com a tabela real reproduz o ranking do servidor', () => {
    const rows = simulateRanking(entries, rules, real, real)
    const server = rankLeaderboard(
      entries
        .filter((entry) => entry.predictions.length > 0)
        .map((entry) => {
          const score = calculateScore(entry.predictions, defaultRules(), real)
          return {
            ...entry,
            score,
            totalScore: score.reduce((sum, item) => sum + item.score, 0),
          }
        })
    )

    expect(rows.map((row) => [row.userId, row.position, row.total])).toEqual(
      server.map((row) => [row.userId, row.position, row.totalScore])
    )
    expect(rows.every((row) => row.move === 0)).toBe(true)
  })

  it('deixa de fora quem não tem aposta', () => {
    const rows = simulateRanking(entries, rules, real, real)
    expect(rows.map((row) => row.userId)).toEqual(['ana', 'bia'])
  })

  it('uma tabela simulada inverte o ranking e mostra quem subiu', () => {
    const simulated = tableFromOrder(real, swap(TEAM_NAMES, 0, 1))
    const rows = simulateRanking(entries, rules, real, simulated)

    expect(rows[0]).toMatchObject({
      userId: 'bia',
      position: 1,
      realPosition: 2,
      move: 1,
    })
    expect(rows[1]).toMatchObject({
      userId: 'ana',
      position: 2,
      realPosition: 1,
      move: -1,
    })
    expect(rows[0].total).toBe(rows[1].realTotal)
  })

  it('respeita regras cumulativas (temporadas antigas)', () => {
    const legacy = rules.map((rule) =>
      rule.id === 'champion' ? { ...rule, cumulative: true } : rule
    )
    const [plain] = simulateRanking(entries, rules, real, real)
    const [withCumulative] = simulateRanking(entries, legacy, real, real)
    // The champion also scores the exact-position points: +2.
    expect(withCumulative.total).toBe(plain.total + 2)
  })
})

describe('countMovedTeams', () => {
  it('conta os times fora da posição real', () => {
    expect(countMovedTeams(real, real)).toBe(0)
    expect(
      countMovedTeams(real, tableFromOrder(real, swap(TEAM_NAMES, 0, 19)))
    ).toBe(2)
  })
})
