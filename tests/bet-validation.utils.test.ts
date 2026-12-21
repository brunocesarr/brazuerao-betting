import { checkBetTeams, hasDuplicateTeams } from '@/utils/bet-validation.utils'
import { describe, expect, it } from 'vitest'

const TEAMS = ['Flamengo', 'Palmeiras', 'São Paulo', 'Grêmio']

describe('hasDuplicateTeams', () => {
  it('detects duplicates ignoring case and accents', () => {
    expect(hasDuplicateTeams(['São Paulo', 'sao paulo'])).toBe(true)
    expect(hasDuplicateTeams(['Grêmio', 'GREMIO'])).toBe(true)
  })

  it('accepts distinct teams', () => {
    expect(hasDuplicateTeams(TEAMS)).toBe(false)
  })
})

describe('checkBetTeams', () => {
  it('accepts the exact official set in any order and spelling', () => {
    expect(
      checkBetTeams(
        ['Grêmio', 'Flamengo', 'sao paulo', 'Palmeiras'],
        TEAMS,
        true
      )
    ).toBeNull()
  })

  it('rejects teams outside the official list', () => {
    expect(
      checkBetTeams(
        ['Flamengo', 'Palmeiras', 'São Paulo', 'Santos'],
        TEAMS,
        true
      )
    ).toEqual({ code: 'UNKNOWN_TEAMS', teams: ['Santos'] })
  })

  it('rejects a partial bet on the official list', () => {
    expect(
      checkBetTeams(['Flamengo', 'Palmeiras', 'São Paulo'], TEAMS, true)
    ).toEqual({
      code: 'INCOMPLETE',
      missing: ['Grêmio'],
      expected: 4,
      received: 3,
    })
  })

  it('only enforces the size on a provisional list', () => {
    expect(
      checkBetTeams(
        ['Flamengo', 'Palmeiras', 'São Paulo', 'Santos'],
        TEAMS,
        false
      )
    ).toBeNull()
    expect(checkBetTeams(['Flamengo'], TEAMS, false)).toMatchObject({
      code: 'INCOMPLETE',
      expected: 4,
      received: 1,
    })
  })

  it('accepts anything when there is no team list', () => {
    expect(checkBetTeams(['Flamengo'], [], true)).toBeNull()
  })
})
