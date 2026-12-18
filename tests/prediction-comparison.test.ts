import { calculateScore } from '@/services/scoring.service'
import { buildComparison } from '@/utils/prediction-comparison.utils'
import { describe, expect, it } from 'vitest'
import { buildTable, defaultRules, TEAM_NAMES } from './fixtures'

const table = buildTable()
const compare = (predictions: string[]) =>
  buildComparison(
    predictions,
    table,
    calculateScore(predictions, defaultRules(), table)
  )

describe('buildComparison', () => {
  it('aposta perfeita: campeão +3, demais +2, tudo exato', () => {
    const { rows, summary } = compare(TEAM_NAMES)

    expect(rows[0]).toMatchObject({
      predicted: 'Flamengo',
      finishedAt: 1,
      delta: 0,
      points: 3,
      ruleId: 'champion',
    })
    expect(rows[1]).toMatchObject({ points: 2, ruleId: 'position' })
    expect(summary).toEqual({ exact: 20, scoredTeams: 20, points: 41 })
  })

  it('1º e 2º trocados: setas e pontos de zona; a soma bate com o total', () => {
    const predictions = ['Palmeiras', 'Flamengo', ...TEAM_NAMES.slice(2)]
    const score = calculateScore(predictions, defaultRules(), table)
    const { rows, summary } = buildComparison(predictions, table, score)

    expect(rows[0]).toMatchObject({
      predicted: 'Palmeiras',
      finishedAt: 2,
      delta: 1, // terminou 1 abaixo do apostado
      points: 1,
      ruleId: 'zone',
      actual: expect.objectContaining({ name: 'Flamengo' }),
    })
    expect(rows[1]).toMatchObject({
      predicted: 'Flamengo',
      finishedAt: 1,
      delta: -1,
      points: 1,
    })
    expect(summary.exact).toBe(18)
    expect(summary.points).toBe(
      score.reduce((total, rule) => total + rule.score, 0)
    )
  })

  it('grafia diferente na aposta ainda encontra o time na tabela', () => {
    const predictions = TEAM_NAMES.map((name) =>
      name === 'São Paulo' ? 'sao paulo' : name
    )
    const row = compare(predictions).rows[7]
    expect(row).toMatchObject({
      predicted: 'sao paulo',
      finishedAt: 8,
      delta: 0,
      points: 2,
    })
  })

  it('time que não disputou o ano: sem posição final e 0 pontos', () => {
    const predictions = [...TEAM_NAMES.slice(0, 19), 'Coritiba']
    const row = compare(predictions).rows[19]
    expect(row).toMatchObject({
      predicted: 'Coritiba',
      finishedAt: null,
      delta: null,
      points: 0,
    })
    expect(row.actual?.name).toBe('Sport')
  })

  it('tamanhos diferentes: linhas = maior lado, lacunas em null', () => {
    const { rows } = buildComparison(TEAM_NAMES.slice(0, 3), table, [])
    expect(rows).toHaveLength(20)
    expect(rows[5]).toMatchObject({
      predicted: null,
      finishedAt: null,
      points: 0,
    })
    expect(rows[5].actual?.name).toBe('Botafogo')
  })

  it('escudos: o do time apostado vem da tabela final; sem escudo fica undefined', () => {
    const withShields = table.map((team) =>
      team.name === 'Flamengo'
        ? { ...team, shield: 'https://s.sde.globo.com/fla.svg' }
        : team
    )
    const predictions = ['Palmeiras', 'Flamengo', ...TEAM_NAMES.slice(2)]
    const { rows } = buildComparison(predictions, withShields, [])

    expect(rows[1].predictedShield).toBe('https://s.sde.globo.com/fla.svg')
    expect(rows[0].actual?.shield).toBe('https://s.sde.globo.com/fla.svg')
    expect(rows[0].predictedShield).toBeUndefined()
  })

  it('com ruleTypeOf: o campeão só conta como posição exata se a regra for cumulativa', () => {
    const ruleTypeOf = (id: string) =>
      ({
        champion: 'EXACT_CHAMPION',
        position: 'EXACT_POSITION',
        zone: 'ZONE_MATCH',
      })[id]
    const [champion, position, zone] = defaultRules()

    const current = buildComparison(
      TEAM_NAMES,
      table,
      calculateScore(TEAM_NAMES, defaultRules(), table),
      ruleTypeOf
    )
    expect(current.summary.exact).toBe(19)

    const legacyRules = [{ ...champion, cumulative: true }, position, zone]
    const legacy = buildComparison(
      TEAM_NAMES,
      table,
      calculateScore(TEAM_NAMES, legacyRules, table),
      ruleTypeOf
    )
    expect(legacy.summary.exact).toBe(20)
    expect(legacy.rows[0]).toMatchObject({
      points: 5,
      ruleIds: ['champion', 'position'],
    })
    expect(legacy.summary.points).toBe(43)
  })
})

describe('extra rules in the comparison', () => {
  it('ignores SPECIAL_* score entries: they are not about the ranking positions', () => {
    const table = [
      { position: 1, played: 38, name: 'Flamengo' },
      { position: 2, played: 38, name: 'Palmeiras' },
    ]
    const { rows } = buildComparison(['Flamengo', 'Palmeiras'], table, [
      { ruleId: 'champion', score: 3, teams: ['Flamengo'] },
      { ruleId: 'SPECIAL_BONUS', score: 4, teams: ['Flamengo'] },
      { ruleId: 'SPECIAL_KAMIKAZE', score: 6, teams: ['Palmeiras'] },
    ])

    expect(rows[0]).toMatchObject({ points: 3, ruleIds: ['champion'] })
    expect(rows[1]).toMatchObject({ points: 0, ruleIds: [] })
  })
})
