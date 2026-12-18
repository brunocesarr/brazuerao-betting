import { RuleTypeEnum } from '@/constants/constants'
import {
  calculateScore,
  calculateSpecialScore,
  resolveSpecialAmounts,
  sanitizeRanges,
  specialRulePoints,
  type SpecialPickInput,
} from '@/services/scoring.service'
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

describe('calculateSpecialScore', () => {
  const table = buildTable()
  const rules = defaultRules()
  const both = { bonus: true, kamikaze: true }
  const pick = (
    kind: SpecialPickInput['kind'],
    team: string,
    position: number,
    status: SpecialPickInput['status'] = 'ACTIVE'
  ): SpecialPickInput => ({ kind, team, position, status })

  it('the amount is the highest rule value + 1', () => {
    expect(specialRulePoints(rules)).toBe(4)
    expect(specialRulePoints([])).toBe(1)
  })

  it('bonus: right pays 4, wrong and denied pay 0', () => {
    const right = calculateSpecialScore(
      [pick('BONUS', 'Palmeiras', 2)],
      both,
      rules,
      table
    )
    expect(right).toEqual([
      { ruleId: 'SPECIAL_BONUS', score: 4, teams: ['Palmeiras'] },
    ])

    const wrong = calculateSpecialScore(
      [pick('BONUS', 'Palmeiras', 3)],
      both,
      rules,
      table
    )
    expect(wrong[0]).toMatchObject({ score: 0, teams: [] })

    const denied = calculateSpecialScore(
      [pick('BONUS', 'Palmeiras', 2, 'DENIED')],
      both,
      rules,
      table
    )
    expect(denied[0]).toMatchObject({ score: 0, teams: [] })
  })

  it('kamikaze right on the champion: +6 on top of the standard 3 (9 total)', () => {
    const [entry] = calculateSpecialScore(
      [pick('KAMIKAZE', 'Flamengo', 1)],
      both,
      rules,
      table
    )
    expect(entry).toMatchObject({ ruleId: 'SPECIAL_KAMIKAZE', score: 6 })
  })

  it('kamikaze right on another position: +4 (the position is worth 2, tripled)', () => {
    const [entry] = calculateSpecialScore(
      [pick('KAMIKAZE', 'Cruzeiro', 3)],
      both,
      rules,
      table
    )
    expect(entry.score).toBe(4)
  })

  it('kamikaze wrong (even in the right zone) costs 4', () => {
    const [entry] = calculateSpecialScore(
      [pick('KAMIKAZE', 'Palmeiras', 1)],
      both,
      rules,
      table
    )
    expect(entry).toMatchObject({ score: -4, teams: [] })
  })

  it('names are matched without accents, case or extra spaces', () => {
    const [entry] = calculateSpecialScore(
      [pick('BONUS', '  sao   PAULO ', 8)],
      both,
      rules,
      table
    )
    expect(entry).toMatchObject({ score: 4, teams: ['São Paulo'] })
  })

  it('a position outside the table never hits', () => {
    const [entry] = calculateSpecialScore(
      [pick('KAMIKAZE', 'Flamengo', 25)],
      both,
      rules,
      table
    )
    expect(entry.score).toBe(-4)
  })

  it('picks of a disabled rule are ignored; no pick gives no entry', () => {
    const picks = [pick('BONUS', 'Flamengo', 1), pick('KAMIKAZE', 'Sport', 1)]
    expect(
      calculateSpecialScore(
        picks,
        { bonus: false, kamikaze: false },
        rules,
        table
      )
    ).toEqual([])
    expect(
      calculateSpecialScore(
        picks,
        { bonus: true, kamikaze: false },
        rules,
        table
      )
    ).toHaveLength(1)
    expect(calculateSpecialScore([], both, rules, table)).toEqual([])
  })

  it('legacy cumulative champion: kamikaze triples 3 + 2', () => {
    const legacy = defaultRules().map((r) =>
      r.id === 'champion' ? { ...r, cumulative: true } : r
    )
    const [entry] = calculateSpecialScore(
      [pick('KAMIKAZE', 'Flamengo', 1)],
      both,
      legacy,
      table
    )
    expect(entry.score).toBe(10)
  })

  it('the standard score is not affected', () => {
    const before = calculateScore(TEAM_NAMES, rules, table)
    calculateSpecialScore([pick('KAMIKAZE', 'Sport', 1)], both, rules, table)
    expect(calculateScore(TEAM_NAMES, rules, table)).toEqual(before)
  })

  it('kamikaze is additional: the same delta whether or not the main ranking agrees', () => {
    const kamikaze = [pick('KAMIKAZE', 'Flamengo', 1)]
    const agrees = TEAM_NAMES
    const disagrees = ['Palmeiras', 'Flamengo', ...TEAM_NAMES.slice(2)]

    const delta = calculateSpecialScore(kamikaze, both, rules, table)[0].score
    expect(delta).toBe(6)

    const total = (predictions: string[]) =>
      calculateScore(predictions, rules, table).reduce(
        (sum, r) => sum + r.score,
        0
      ) + delta

    // standard score + 6, never replaced by a 3x value
    expect(total(agrees)).toBe(
      calculateScore(agrees, rules, table).reduce(
        (sum, r) => sum + r.score,
        0
      ) + 6
    )
    expect(total(disagrees)).toBe(
      calculateScore(disagrees, rules, table).reduce(
        (sum, r) => sum + r.score,
        0
      ) + 6
    )
  })
})

describe('special rule ids', () => {
  it('start with the prefix the UI uses to skip them', async () => {
    const { isSpecialRuleId } = await import('@/utils/special-rules.utils')
    const { SPECIAL_BONUS_RULE_ID, SPECIAL_KAMIKAZE_RULE_ID } =
      await import('@/services/scoring.service')
    expect(isSpecialRuleId(SPECIAL_BONUS_RULE_ID)).toBe(true)
    expect(isSpecialRuleId(SPECIAL_KAMIKAZE_RULE_ID)).toBe(true)
    expect(isSpecialRuleId('champion')).toBe(false)
  })
})

describe('customized extra rules', () => {
  const table = buildTable()
  const rules = defaultRules()
  const pick = (
    kind: SpecialPickInput['kind'],
    team: string,
    position: number
  ): SpecialPickInput => ({ kind, team, position, status: 'ACTIVE' })
  const flags = { bonus: true, kamikaze: true }

  it('without customization the numbers are the automatic ones (3x, 4, 4)', () => {
    expect(resolveSpecialAmounts(rules)).toEqual({
      bonusPoints: 4,
      kamikazeMultiplier: 3,
      kamikazePenalty: 4,
    })
    expect(
      resolveSpecialAmounts(rules, {
        bonusPoints: null,
        kamikazePenalty: null,
      })
    ).toEqual({ bonusPoints: 4, kamikazeMultiplier: 3, kamikazePenalty: 4 })
  })

  it('multiplier: a correct kamikaze adds (multiplier - 1) x the position points', () => {
    const score = (
      kamikazeMultiplier: number,
      team: string,
      position: number
    ) =>
      calculateSpecialScore(
        [pick('KAMIKAZE', team, position)],
        { ...flags, kamikazeMultiplier },
        rules,
        table
      )[0].score

    expect(score(2, 'Flamengo', 1)).toBe(3) // champion 3 x (2 - 1)
    expect(score(3, 'Flamengo', 1)).toBe(6)
    expect(score(5, 'Flamengo', 1)).toBe(12)
    expect(score(5, 'Cruzeiro', 3)).toBe(8) // exact position 2 x 4
  })

  it('custom penalty replaces the automatic one; 0 means no penalty', () => {
    const miss = (kamikazePenalty: number | null) =>
      calculateSpecialScore(
        [pick('KAMIKAZE', 'Sport', 1)],
        { ...flags, kamikazePenalty },
        rules,
        table
      )[0].score

    expect(miss(null)).toBe(-4)
    expect(miss(2)).toBe(-2)
    expect(miss(10)).toBe(-10)
    expect(Object.is(miss(0), -0) || miss(0) === 0).toBe(true)
  })

  it('custom bonus points replace the automatic amount', () => {
    const bonus = (bonusPoints: number | null) =>
      calculateSpecialScore(
        [pick('BONUS', 'Flamengo', 1)],
        { ...flags, bonusPoints },
        rules,
        table
      )[0].score

    expect(bonus(null)).toBe(4)
    expect(bonus(7)).toBe(7)
    expect(bonus(0)).toBe(0)
  })

  it('the automatic amount follows the season rules (champion 5 -> 6)', () => {
    const legacy = defaultRules().map((r) =>
      r.id === 'champion' ? { ...r, points: 5 } : r
    )
    expect(resolveSpecialAmounts(legacy).bonusPoints).toBe(6)
  })
})
