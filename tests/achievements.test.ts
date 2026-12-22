import {
  SPECIAL_BONUS_RULE_ID,
  SPECIAL_KAMIKAZE_RULE_ID,
} from '@/services/scoring.service'
import {
  buildGroupAchievements,
  type SeasonRecord,
  type SeasonResultRecord,
} from '@/utils/achievements.utils'
import { describe, expect, it } from 'vitest'
import { buildTable, TEAM_NAMES } from './fixtures'

const table = buildTable()
const reversed = [...TEAM_NAMES].reverse()

const result = (
  userId: string,
  position: number,
  fields: Partial<SeasonResultRecord> = {}
): SeasonResultRecord => ({
  userId,
  username: userId,
  position,
  totalScore: 0,
  score: [],
  predictions: reversed,
  ...fields,
})

const season = (
  year: number,
  results: SeasonResultRecord[],
  fields: Partial<SeasonRecord> = {}
): SeasonRecord => ({
  year,
  results,
  table,
  championRuleIds: [],
  ...fields,
})

const medalsOf = (
  awards: ReturnType<typeof buildGroupAchievements>['awards'],
  userId: string
) => awards.filter((a) => a.userId === userId).map((a) => a.medal)

describe('buildGroupAchievements: medalhas da temporada', () => {
  it('campeão e lanterna, com empate dividindo a medalha', () => {
    const { awards } = buildGroupAchievements([
      season(2025, [
        result('ana', 1),
        result('bia', 1),
        result('caio', 3),
        result('dani', 4),
        result('edu', 4),
      ]),
    ])
    expect(medalsOf(awards, 'ana')).toContain('champion')
    expect(medalsOf(awards, 'bia')).toContain('champion')
    expect(medalsOf(awards, 'dani')).toContain('lantern')
    expect(medalsOf(awards, 'edu')).toContain('lantern')
    expect(medalsOf(awards, 'caio')).not.toContain('lantern')
  })

  it('sozinho no grupo, ou todos empatados: ninguém é lanterna', () => {
    const solo = buildGroupAchievements([season(2025, [result('ana', 1)])])
    expect(medalsOf(solo.awards, 'ana')).toEqual(['champion'])

    const tied = buildGroupAchievements([
      season(2025, [result('ana', 1), result('bia', 1)]),
    ])
    expect(tied.awards.some((a) => a.medal === 'lantern')).toBe(false)
  })

  it('Nostradamus pela tabela, sem acento/caixa; sem tabela, pela regra de campeão', () => {
    const { awards } = buildGroupAchievements([
      season(2025, [
        result('ana', 1, { predictions: ['FLAMENGO', ...reversed.slice(1)] }),
        result('bia', 2),
      ]),
      season(
        2024,
        [
          result('ana', 2),
          result('bia', 1, {
            score: [{ ruleId: 'champ', score: 3, teams: ['Palmeiras'] }],
          }),
        ],
        { table: [], championRuleIds: ['champ'] }
      ),
    ])
    expect(awards).toContainEqual(
      expect.objectContaining({
        medal: 'nostradamus',
        year: 2025,
        userId: 'ana',
        detail: 'Flamengo',
      })
    )
    expect(awards).toContainEqual(
      expect.objectContaining({
        medal: 'nostradamus',
        year: 2024,
        userId: 'bia',
        detail: 'Palmeiras',
      })
    )
    expect(
      awards.filter(
        (a) =>
          a.medal === 'nostradamus' && a.userId === 'bia' && a.year === 2025
      )
    ).toEqual([])
  })

  it('kamikaze e bônus certeiros só com pontos positivos', () => {
    const { awards } = buildGroupAchievements([
      season(2025, [
        result('ana', 1, {
          score: [
            { ruleId: SPECIAL_KAMIKAZE_RULE_ID, score: 4, teams: ['Bahia'] },
            { ruleId: SPECIAL_BONUS_RULE_ID, score: 4, teams: ['Santos'] },
          ],
        }),
        result('bia', 2, {
          score: [{ ruleId: SPECIAL_KAMIKAZE_RULE_ID, score: -4, teams: [] }],
        }),
      ]),
    ])
    expect(awards).toContainEqual(
      expect.objectContaining({
        medal: 'kamikaze',
        userId: 'ana',
        detail: 'Bahia em 7º',
      })
    )
    expect(awards).toContainEqual(
      expect.objectContaining({
        medal: 'bonus',
        userId: 'ana',
        detail: 'Santos em 12º',
      })
    )
    expect(medalsOf(awards, 'bia')).not.toContain('kamikaze')
  })

  it('Mira laser: mais posições exatas (empate leva junto); exige 2+ jogadores', () => {
    const swap = [...TEAM_NAMES]
    ;[swap[0], swap[1]] = [swap[1], swap[0]]
    const { awards } = buildGroupAchievements([
      season(2025, [
        result('ana', 1, { predictions: TEAM_NAMES }),
        result('bia', 2, { predictions: swap }),
        result('caio', 3),
      ]),
    ])
    expect(awards).toContainEqual(
      expect.objectContaining({
        medal: 'sniper',
        userId: 'ana',
        detail: '20 posições exatas',
      })
    )
    expect(medalsOf(awards, 'bia')).not.toContain('sniper')

    const solo = buildGroupAchievements([
      season(2025, [result('ana', 1, { predictions: TEAM_NAMES })]),
    ])
    expect(medalsOf(solo.awards, 'ana')).not.toContain('sniper')
  })

  it('Coveiro: os 4 últimos do palpite são os 4 rebaixados, em qualquer ordem', () => {
    const bottomShuffled = [
      ...TEAM_NAMES.slice(0, 16),
      ...TEAM_NAMES.slice(16).reverse(),
    ]
    const { awards } = buildGroupAchievements([
      season(2025, [
        result('ana', 1, { predictions: bottomShuffled }),
        result('bia', 2),
      ]),
    ])
    expect(medalsOf(awards, 'ana')).toContain('gravedigger')
    expect(medalsOf(awards, 'bia')).not.toContain('gravedigger')
  })
})

describe('buildGroupAchievements: Hall da Fama', () => {
  const seasons = [
    season(2024, [result('ana', 1), result('bia', 2), result('caio', 3)]),
    season(2025, [
      result('ana', 3),
      result('bia', 1, { username: 'Bia Nova' }),
      result('caio', 2),
    ]),
    season(2026, [result('bia', 1), result('caio', 2)]),
  ]

  it('títulos, pódios, lanternas, média e o nome mais recente', () => {
    const { hallOfFame, years } = buildGroupAchievements(seasons)
    expect(years).toEqual([2026, 2025, 2024])
    expect(hallOfFame.map((e) => e.userId)).toEqual(['bia', 'ana', 'caio'])

    const bia = hallOfFame[0]
    expect(bia).toMatchObject({
      username: 'bia',
      seasons: 3,
      titles: 2,
      podiums: 3,
      bestPosition: 1,
    })
    expect(bia.averagePosition).toBeCloseTo(4 / 3)
    expect(bia.medals.champion).toBe(2)

    const caio = hallOfFame.find((e) => e.userId === 'caio')
    expect(caio).toMatchObject({ titles: 0, lanterns: 2 })
    expect(caio?.medals.lantern).toBe(2)
  })

  it('temporadas sem resultado são ignoradas', () => {
    expect(buildGroupAchievements([season(2027, [])])).toEqual({
      years: [],
      awards: [],
      hallOfFame: [],
    })
  })
})
