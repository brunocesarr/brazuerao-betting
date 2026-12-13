import {
  getDetailsStatus,
  leaderboardDetailsHref,
  parseSeasonParam,
} from '@/utils/leaderboard-details.utils'
import { describe, expect, it } from 'vitest'

describe('leaderboardDetailsHref', () => {
  it('inclui o ano quando informado', () => {
    expect(leaderboardDetailsHref('u1', 'g1', 2025)).toBe(
      '/leaderboard/details?userId=u1&groupId=g1&season=2025'
    )
  })

  it('sem ano (fora da tela de ranking), mantém o formato antigo', () => {
    expect(leaderboardDetailsHref('u1', 'g1', null)).toBe(
      '/leaderboard/details?userId=u1&groupId=g1'
    )
  })
})

describe('parseSeasonParam', () => {
  it('aceita ano válido e rejeita o resto', () => {
    expect(parseSeasonParam('2023')).toBe(2023)
    expect(parseSeasonParam(null)).toBeNull()
    expect(parseSeasonParam('')).toBeNull()
    expect(parseSeasonParam('2025abc')).toBeNull()
    expect(parseSeasonParam('25')).toBeNull()
  })
})

describe('getDetailsStatus', () => {
  const base = {
    userId: 'u1',
    groupId: 'g1',
    ready: false,
    unavailable: false,
    found: false,
  }

  it('recarregou a página: espera o ranking certo em vez de voltar', () => {
    expect(getDetailsStatus(base)).toBe('loading')
  })

  it('ranking carregado: encontrado ou não', () => {
    expect(getDetailsStatus({ ...base, ready: true, found: true })).toBe(
      'found'
    )
    expect(getDetailsStatus({ ...base, ready: true, found: false })).toBe(
      'not-found'
    )
  })

  it('grupo sem acesso naquele ano, ou link incompleto: volta ao ranking', () => {
    expect(getDetailsStatus({ ...base, unavailable: true })).toBe('not-found')
    expect(getDetailsStatus({ ...base, groupId: null })).toBe('not-found')
  })
})
