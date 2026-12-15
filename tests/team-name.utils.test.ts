import { isBetOutdated, normalizeTeamName } from '@/utils/team-name.utils'
import { describe, expect, it } from 'vitest'

describe('normalizeTeamName', () => {
  it('ignora acentos, caixa e espaços extras', () => {
    expect(normalizeTeamName('  São   Paulo ')).toBe('sao paulo')
    expect(normalizeTeamName('GRÊMIO')).toBe('gremio')
  })

  it('trata hífen, travessão e pontuação como espaço', () => {
    expect(normalizeTeamName('Athletico-PR')).toBe(
      normalizeTeamName('Athletico PR')
    )
    expect(normalizeTeamName('Atlético–MG')).toBe('atletico mg')
  })

  it('resolve apelidos conhecidos para a mesma chave', () => {
    expect(normalizeTeamName('Red Bull Bragantino')).toBe(
      normalizeTeamName('Bragantino')
    )
    expect(normalizeTeamName('Atlético Mineiro')).toBe(
      normalizeTeamName('Atlético-MG')
    )
    expect(normalizeTeamName('Vasco da Gama')).toBe(normalizeTeamName('Vasco'))
  })

  it('mantém clubes diferentes distintos', () => {
    expect(normalizeTeamName('Atlético-MG')).not.toBe(
      normalizeTeamName('Atlético-GO')
    )
    expect(normalizeTeamName('Athletico-PR')).not.toBe(
      normalizeTeamName('Atlético-MG')
    )
  })
})

describe('isBetOutdated', () => {
  it('não marca como desatualizada uma aposta com grafia alternativa', () => {
    expect(
      isBetOutdated(
        ['Red Bull Bragantino', 'Vasco da Gama', 'Athletico Paranaense'],
        ['Bragantino', 'Vasco', 'Athletico-PR']
      )
    ).toBe(false)
  })

  it('marca como desatualizada quando falta um time', () => {
    expect(isBetOutdated(['Flamengo'], ['Flamengo', 'Palmeiras'])).toBe(true)
  })
})
