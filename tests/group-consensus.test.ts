import { buildGroupConsensus } from '@/utils/group-consensus.utils'
import { describe, expect, it } from 'vitest'
import { buildTable } from './fixtures'

const TEAMS = ['A', 'B', 'C', 'D']
const member = (userId: string, predictions: string[]) => ({
  userId,
  username: userId,
  predictions,
})

describe('buildGroupConsensus', () => {
  const entries = [
    member('ana', ['A', 'B', 'C', 'D']),
    member('bia', ['A', 'C', 'B', 'D']),
    member('caio', ['D', 'A', 'B', 'C']),
    member('dani', []),
  ]

  it('média por time, ordenada, e contagem por posição', () => {
    const result = buildGroupConsensus(entries)

    expect(result.members).toBe(3)
    expect(result.size).toBe(4)
    expect(result.teams.map((team) => team.team)).toEqual(['A', 'B', 'C', 'D'])
    const a = result.teams[0]
    expect(a.average).toBeCloseTo(4 / 3)
    expect(a.counts).toEqual([2, 1, 0, 0])
    expect(result.teams[3].counts).toEqual([1, 0, 0, 2])
  })

  it('compara nomes sem acento/caixa e mostra o nome oficial da tabela', () => {
    const result = buildGroupConsensus(
      [member('ana', ['sao paulo']), member('bia', ['São Paulo'])],
      { table: buildTable(['São Paulo']) }
    )
    expect(result.teams).toHaveLength(1)
    expect(result.teams[0]).toMatchObject({
      team: 'São Paulo',
      counts: [2],
      real: 1,
    })
  })

  it('do contra: compara com a média dos OUTROS, maior diferença primeiro', () => {
    const result = buildGroupConsensus(entries, {
      viewerId: 'caio',
      minContrarianGap: 1,
    })
    expect(result.contrarian[0]).toMatchObject({
      team: 'D',
      mine: 1,
      othersAverage: 4,
      diff: -3,
    })
    expect(result.teams.find((team) => team.team === 'D')?.mine).toBe(1)
  })

  it('do contra: diferenças pequenas não contam; sem viewer, lista vazia', () => {
    expect(
      buildGroupConsensus(entries, { viewerId: 'ana' }).contrarian
    ).toEqual([])
    expect(buildGroupConsensus(entries).contrarian).toEqual([])
  })

  it('palpite mais ousado que acertou: o acerto mais longe da média dos outros', () => {
    // Real table: D, A, B, C. caio got all four right; D in 1st is the
    // boldest (others put it 4th on average).
    const result = buildGroupConsensus(entries, {
      table: buildTable(['D', 'A', 'B', 'C']),
    })
    expect(result.boldestHit).toEqual({
      userId: 'caio',
      username: 'caio',
      team: 'D',
      position: 1,
      othersAverage: 4,
      distance: 3,
      sameCount: 0,
    })
  })

  it('sem tabela, ou acerto igual ao do grupo: nenhum ousado', () => {
    expect(buildGroupConsensus(entries).boldestHit).toBeNull()
    const same = [member('ana', TEAMS), member('bia', TEAMS)]
    expect(
      buildGroupConsensus(same, { table: buildTable(TEAMS) }).boldestHit
    ).toBeNull()
  })
})
