import { describe, expect, it } from 'vitest'
import {
  findBetsWithUnknownTeams,
  predictionsOf,
  summarizeUnknownTeams,
  teamNamesOf,
  unknownTeamNames,
} from '../utils/bet-teams.utils'

const TABLE = [
  { name: 'Flamengo', played: 38 },
  { name: 'Palmeiras', played: 38 },
  { name: 'Bragantino', played: 38 },
  { name: 'Athletico-PR', played: 38 },
]

describe('teamNamesOf', () => {
  it('reads names from objects and strings', () => {
    expect(teamNamesOf(TABLE)).toEqual([
      'Flamengo',
      'Palmeiras',
      'Bragantino',
      'Athletico-PR',
    ])
    expect(teamNamesOf(['Santos', ' ', 'Vasco'])).toEqual(['Santos', 'Vasco'])
  })

  it('returns null when nothing is usable', () => {
    expect(teamNamesOf(null)).toBeNull()
    expect(teamNamesOf([])).toBeNull()
    expect(teamNamesOf([{ team: 'x' }])).toBeNull()
  })
})

describe('predictionsOf', () => {
  it('keeps only strings', () => {
    expect(predictionsOf(['A', 1, null, 'B'])).toEqual(['A', 'B'])
    expect(predictionsOf({})).toEqual([])
  })
})

describe('unknownTeamNames', () => {
  const known = TABLE.map((team) => team.name)

  it('accepts aliases, accents and case differences', () => {
    expect(
      unknownTeamNames(
        [
          'flamengo',
          'Red Bull Bragantino',
          'Athletico Paranaense',
          'Athletico',
        ],
        known
      )
    ).toEqual([])
  })

  it('reports each unknown name once', () => {
    expect(unknownTeamNames(['Grêmio', 'gremio', 'Palmeiras'], known)).toEqual([
      'Grêmio',
    ])
  })
})

describe('findBetsWithUnknownTeams', () => {
  it('returns only offending bets', () => {
    const known = TABLE.map((team) => team.name)
    const problems = findBetsWithUnknownTeams(
      [
        {
          id: 'ok',
          userId: 'u1',
          groupId: 'g1',
          predictions: [
            'Flamengo',
            'Palmeiras',
            'RB Bragantino',
            'Athletico-PR',
          ],
        },
        {
          id: 'bad',
          userId: 'u2',
          groupId: 'g1',
          predictions: ['Flamengo', 'Grêmio', 'Palmeiras', 'Inter'],
        },
      ],
      known
    )

    expect(problems).toEqual([
      {
        betId: 'bad',
        userId: 'u2',
        groupId: 'g1',
        unknown: ['Grêmio', 'Inter'],
      },
    ])
    expect(summarizeUnknownTeams(problems)).toEqual(['Grêmio', 'Inter'])
  })
})
