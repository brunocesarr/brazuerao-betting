import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTable } from './fixtures'

const mocks = vi.hoisted(() => ({ findUnique: vi.fn() }))

vi.mock('@/lib/prisma', () => ({
  prisma: { groupSeason: { findUnique: mocks.findUnique } },
}))

import {
  getFinalStandingsForGroup,
  parseStoredTable,
} from '@/lib/final-standings'

const complete = buildTable()
const row = (overrides: Record<string, unknown>) => ({
  closedAt: new Date('2025-12-10T12:00:00Z'),
  finalStandings: null,
  season: { finalStandings: complete },
  ...overrides,
})

describe('getFinalStandingsForGroup', () => {
  beforeEach(() => mocks.findUnique.mockReset())

  it('grupo sem entrada no ano, ou bolão aberto: sem tabela', async () => {
    mocks.findUnique.mockResolvedValueOnce(null)
    await expect(getFinalStandingsForGroup('g1', 2025)).resolves.toMatchObject({
      closed: false,
      table: [],
    })

    mocks.findUnique.mockResolvedValueOnce(row({ closedAt: null }))
    await expect(getFinalStandingsForGroup('g1', 2026)).resolves.toMatchObject({
      closed: false,
      table: [],
    })
  })

  it('encerrado pela temporada: tabela final da temporada', async () => {
    mocks.findUnique.mockResolvedValueOnce(row({}))
    const result = await getFinalStandingsForGroup('g1', 2025)
    expect(result).toMatchObject({
      closed: true,
      source: 'season',
      partial: false,
    })
    expect(result.table).toHaveLength(20)
  })

  it('finalizado pelo admin: a tabela do grupo tem prioridade e é ordenada', async () => {
    const own = [...complete].reverse()
    mocks.findUnique.mockResolvedValueOnce(row({ finalStandings: own }))
    const result = await getFinalStandingsForGroup('g1', 2025)
    expect(result.source).toBe('group')
    expect(result.table.map((t) => t.position)).toEqual(
      complete.map((t) => t.position)
    )
  })

  it('finalizado antes do fim do campeonato: partial', async () => {
    mocks.findUnique.mockResolvedValueOnce(
      row({ finalStandings: buildTable(undefined, 30) })
    )
    await expect(getFinalStandingsForGroup('g1', 2025)).resolves.toMatchObject({
      source: 'group',
      partial: true,
    })
  })
})

describe('parseStoredTable', () => {
  it('ignora linhas inválidas', () => {
    expect(
      parseStoredTable([
        { position: 2, played: 38, name: ' Palmeiras ' },
        { position: 0, played: 38, name: 'X' },
        { position: 1, played: 38, name: '' },
        null,
        { position: 1, played: 38, name: 'Flamengo', shield: 'https://e.svg' },
      ])
    ).toEqual([
      { position: 1, played: 38, name: 'Flamengo', shield: 'https://e.svg' },
      { position: 2, played: 38, name: 'Palmeiras' },
    ])
    expect(parseStoredTable('lixo')).toEqual([])
  })
})
