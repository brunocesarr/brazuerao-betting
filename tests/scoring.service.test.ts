import { RuleTypeEnum } from '@/constants/constants'
import { calculateScore, sanitizeRanges } from '@/services/scoring.service'
import { describe, expect, it } from 'vitest'
import { buildTable, defaultRules, rule, TEAM_NAMES } from './fixtures'

const scores = (result: { score: number }[]) => result.map((r) => r.score)

describe('calculateScore', () => {
  it('perfect bet: champion 3 + 19 exact positions x2; zone does not repeat teams', () => {
    const result = calculateScore(TEAM_NAMES, defaultRules(), buildTable())
    expect(scores(result)).toEqual([3, 38, 0])
  })

  it('swapping 1st and 2nd: no champion, 18 exact, both score in zone 1–4', () => {
    const predictions = ['Palmeiras', 'Flamengo', ...TEAM_NAMES.slice(2)]
    const result = calculateScore(predictions, defaultRules(), buildTable())
    expect(scores(result)).toEqual([0, 36, 2])
    expect(result[2].teams.sort()).toEqual(['Flamengo', 'Palmeiras'])
  })

  it('#1 ignores accents, case and spacing, and reports the official name', () => {
    const table = buildTable([
      'Grêmio',
      ...TEAM_NAMES.filter((t) => t !== 'Grêmio'),
    ])
    const predictions = table.map((t) =>
      t.name === 'Grêmio'
        ? '  gremio '
        : t.name === 'São Paulo'
          ? 'SAO   paulo'
          : t.name
    )

    const [champion, position] = calculateScore(
      predictions,
      defaultRules(),
      table
    )

    expect(champion).toMatchObject({ score: 3, teams: ['Grêmio'] })
    expect(position.teams).toContain('São Paulo')
    expect(position.score).toBe(38)
  })

  it('#2 does not mutate the rules array and returns in priority order', () => {
    const [champion, position, zone] = defaultRules()
    const rules = [zone, champion, position]
    const before = rules.map((r) => r.id)

    const result = calculateScore(TEAM_NAMES, rules, buildTable())

    expect(rules.map((r) => r.id)).toEqual(before)
    expect(result.map((r) => r.ruleId)).toEqual([
      'champion',
      'position',
      'zone',
    ])
  })

  it('#3 overlapping zone ranges count a team only once', () => {
    const zone = rule({
      id: 'zone',
      ruleType: RuleTypeEnum.zone,
      points: 1,
      priority: 1,
      ranges: [
        { rangeStart: 1, rangeEnd: 4 },
        { rangeStart: 1, rangeEnd: 6 },
      ],
    })
    const [result] = calculateScore(TEAM_NAMES, [zone], buildTable())
    expect(result.score).toBe(6)
    expect(new Set(result.teams).size).toBe(result.teams.length)
  })

  it('#3 overlapping ranges in exact position also count once', () => {
    const position = rule({
      id: 'position',
      ruleType: RuleTypeEnum.position,
      points: 2,
      priority: 1,
      ranges: [
        { rangeStart: 1, rangeEnd: 4 },
        { rangeStart: 3, rangeEnd: 6 },
      ],
    })
    const [result] = calculateScore(TEAM_NAMES, [position], buildTable())
    expect(result.score).toBe(12)
  })

  it('#14 ranges outside the table are clamped and invalid ranges ignored', () => {
    const names = TEAM_NAMES.slice(0, 10)
    const zone = rule({
      id: 'zone',
      ruleType: RuleTypeEnum.zone,
      points: 1,
      priority: 1,
      ranges: [
        { rangeStart: 1, rangeEnd: 4 },
        { rangeStart: 5, rangeEnd: 16 },
        { rangeStart: 17, rangeEnd: 20 },
        { rangeStart: 8, rangeEnd: 3 },
      ],
    })
    const [result] = calculateScore(names, [zone], buildTable(names))
    expect(result.score).toBe(10)
  })

  it('zone without ranges scores zero and does not break', () => {
    const zone = rule({
      id: 'zone',
      ruleType: RuleTypeEnum.zone,
      points: 1,
      priority: 1,
    })
    expect(calculateScore(TEAM_NAMES, [zone], buildTable())[0].score).toBe(0)
  })

  it('regra cumulativa (2023–2025): o campeão também pontua na posição exata', () => {
    const [champion, position, zone] = defaultRules()
    const result = calculateScore(
      TEAM_NAMES,
      [{ ...champion, cumulative: true }, position, zone],
      buildTable()
    )
    expect(scores(result)).toEqual([3, 40, 0])
    expect(result[1].teams).toContain('Flamengo')
  })

  it('sem cumulativa (2026): o campeão não entra na posição exata', () => {
    const result = calculateScore(TEAM_NAMES, defaultRules(), buildTable())
    expect(result[1].teams).not.toContain('Flamengo')
  })
})

describe('sanitizeRanges', () => {
  it('clamps, drops inverted/non-numeric ranges and accepts null', () => {
    expect(
      sanitizeRanges(
        [
          { rangeStart: 0, rangeEnd: 25 },
          { rangeStart: 9, rangeEnd: 2 },
          { rangeStart: Number.NaN, rangeEnd: 3 },
        ],
        20
      )
    ).toEqual([{ rangeStart: 1, rangeEnd: 20 }])
    expect(sanitizeRanges(null, 20)).toEqual([])
  })
})
