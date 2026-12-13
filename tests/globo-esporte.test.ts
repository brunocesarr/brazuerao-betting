import { parseGloboStandings } from '@/lib/globo-esporte'
import { describe, expect, it } from 'vitest'
import { TEAM_NAMES } from './fixtures'

const geTeam = (ordem: number, nome: string, jogos: unknown = 38) => ({
  ordem,
  jogos,
  nome_popular: nome,
  escudo: `https://s.sde.globo.com/${ordem}.svg`,
})

/**
 * Minimal page: only the script line the parser looks for. No markup is
 * needed, the regex ignores everything around it.
 */
const page = (teams: unknown[]) =>
  'window.__ge = {};\nconst classificacao = ' +
  JSON.stringify({ classificacao: teams }) +
  ';\n'

const validTeams = () => TEAM_NAMES.map((name, i) => geTeam(i + 1, name))

describe('parseGloboStandings (#13)', () => {
  it('reads a valid table', () => {
    const table = parseGloboStandings(page(validTeams()))
    expect(table).toHaveLength(20)
    expect(table[0]).toEqual({
      position: 1,
      played: 38,
      name: 'Flamengo',
      shield: 'https://s.sde.globo.com/1.svg',
    })
  })

  it('fails clearly when the table script is missing', () => {
    expect(() => parseGloboStandings('pagina sem a tabela')).toThrow(/layout/)
  })

  it('fails clearly when the JSON is invalid', () => {
    expect(() =>
      parseGloboStandings('const classificacao = {quebrado};')
    ).toThrow(/JSON/)
  })

  it('rejects a repeated position', () => {
    const teams = validTeams()
    teams[1] = geTeam(1, 'Palmeiras')
    expect(() => parseGloboStandings(page(teams))).toThrow(/repetida/)
  })

  it('rejects an empty name and non-numeric matches', () => {
    const teams = validTeams()
    teams[3] = geTeam(4, '   ')
    teams[5] = geTeam(6, 'Botafogo', 'x')
    expect(() => parseGloboStandings(page(teams))).toThrow(/nome vazio/)
  })
})
