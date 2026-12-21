import { parseGloboStandings } from '@/lib/globo-esporte'
import { isPreseasonTable } from '@/utils/standings-table.utils'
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
  `window.__ge = {};\nconst classificacao = ${JSON.stringify({
    classificacao: teams,
  })};\n`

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

  it('rejects positions that are not a ranking', () => {
    // 1,2,3,4,5,2,7…: a repeated 2 far from its group is not a tie.
    const teams = validTeams()
    teams[5] = geTeam(2, TEAM_NAMES[5])
    expect(() => parseGloboStandings(page(teams))).toThrow(/repetida/)
  })

  it('rejects an empty name and non-numeric matches', () => {
    const teams = validTeams()
    teams[3] = geTeam(4, '   ')
    teams[5] = geTeam(6, 'Botafogo', 'x')
    expect(() => parseGloboStandings(page(teams))).toThrow(/nome vazio/)
  })
})

describe('parseGloboStandings: ties', () => {
  it('reads a pre-season table (everybody 1st, 0 games) in page order', () => {
    const teams = TEAM_NAMES.map((name) => geTeam(1, name, 0))
    const table = parseGloboStandings(page(teams))

    expect(table.map((team) => team.position)).toEqual(
      TEAM_NAMES.map((_, i) => i + 1)
    )
    expect(table.map((team) => team.name)).toEqual([...TEAM_NAMES])
    expect(isPreseasonTable(table)).toBe(true)
  })

  it('resolves competition-ranking ties (1,2,2,4) in page order', () => {
    const teams = validTeams()
    teams[2] = geTeam(2, TEAM_NAMES[2])
    const table = parseGloboStandings(page(teams))

    expect(table[1]).toMatchObject({ position: 2, name: TEAM_NAMES[1] })
    expect(table[2]).toMatchObject({ position: 3, name: TEAM_NAMES[2] })
    expect(table[3]).toMatchObject({ position: 4, name: TEAM_NAMES[3] })
  })

  it('resolves dense-ranking ties (1,1,2,3)', () => {
    const teams = TEAM_NAMES.map((name, i) => geTeam(Math.max(1, i), name, 1))
    const table = parseGloboStandings(page(teams))

    expect(table.map((team) => team.position)).toEqual(
      TEAM_NAMES.map((_, i) => i + 1)
    )
    expect(isPreseasonTable(table)).toBe(false)
  })

  it('keeps a table with unique positions untouched', () => {
    const table = parseGloboStandings(page(validTeams()))
    expect(table.map((team) => team.name)).toEqual([...TEAM_NAMES])
  })
})

describe('isPreseasonTable', () => {
  it('is true only when every team has 0 games', () => {
    expect(isPreseasonTable([{ played: 0 }, { played: 0 }])).toBe(true)
    expect(isPreseasonTable([{ played: 0 }, { played: 1 }])).toBe(false)
    expect(isPreseasonTable([])).toBe(false)
  })
})
