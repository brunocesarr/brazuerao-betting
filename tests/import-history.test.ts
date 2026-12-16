import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { RuleTypeEnum } from '@/constants/constants'
import {
  filterParticipants,
  HistoryDataError,
  type HistoryYear,
  resolveExclusions,
  sameStandings,
  scoreYear,
  toStandingsTable,
  unknownRuleTypes,
  validateYear,
  withRuleOverrides,
} from '@/lib/history-import'
import { isTableComplete } from '@/lib/season-lifecycle'
import { HISTORY, TEAM_ALIASES } from '@/scripts/data/brazuerao-history'
import { readParticipantEmails } from '@/scripts/participant-emails'
import { normalizeTeamName } from '@/utils/team-name.utils'
import { defaultRules } from './fixtures'

/** Local-only (gitignored): null in CI. */
const PARTICIPANT_EMAILS = readParticipantEmails()

const problemsOf = (data: HistoryYear): string[] => {
  try {
    validateYear(data, TEAM_ALIASES)
    return []
  } catch (error) {
    if (error instanceof HistoryDataError) return error.problems
    throw error
  }
}

const yearData = (year: number) => {
  const data = HISTORY.find((y) => y.year === year)
  if (!data) throw new Error(`sem dados de ${year}`)
  return data
}

/** Rules a year is scored with: 2026 rules + that year's overrides. */
const rulesFor = (year: number) =>
  withRuleOverrides(defaultRules(), yearData(year).ruleOverrides)

const identity = (participant: string) => ({
  userId: participant,
  username: participant,
})

/**
 * The old app's calculateScore (useOriginalZonesInTable = false): champion
 * +3, then every exact position +2 (including 1st), otherwise +1 inside
 * G4 (1-4), the central block (5-16) or the Z4 (17-20).
 */
function legacyScore(standings: string[], bet: string[]): number {
  const zones = [
    [1, 4],
    [5, 16],
    [17, 20],
  ]
  const finalPosition = new Map(standings.map((team, i) => [team, i + 1]))
  const zoneOf = (position: number) =>
    zones.findIndex(([start, end]) => position >= start && position <= end)

  let score = standings[0] === bet[0] ? 3 : 0
  bet.forEach((team, index) => {
    const predicted = index + 1
    const actual = finalPosition.get(team)
    if (!actual) return
    if (actual === predicted) score += 2
    else if (zoneOf(actual) === zoneOf(predicted)) score += 1
  })
  return score
}

describe('dados históricos (planilhas)', () => {
  it.each(HISTORY.map((y) => [y.year, y] as const))(
    '%i: tabela final com 20 times distintos e completa',
    (_, data) => {
      expect(new Set(data.standings.map(normalizeTeamName)).size).toBe(20)
      expect(isTableComplete(toStandingsTable(data.standings))).toBe(true)
    }
  )

  it('campeões e participantes de cada ano', () => {
    expect(
      HISTORY.map((y) => [y.year, y.standings[0], Object.keys(y.bets).length])
    ).toEqual([
      [2023, 'Palmeiras', 5],
      [2024, 'Botafogo', 6],
      [2025, 'Flamengo', 10],
    ])
    // Quem não tem aposta não participou daquele ano.
    expect(Object.keys(yearData(2023).bets)).not.toContain('Diego')
  })

  it('2023–2025 usam a regra antiga: campeão cumulativo', () => {
    expect(
      HISTORY.map((y) => [
        y.year,
        y.ruleOverrides?.[RuleTypeEnum.champion]?.cumulative,
      ])
    ).toEqual([
      [2023, true],
      [2024, true],
      [2025, true],
    ])
  })

  it('a planilha versionada não contém e-mails', () => {
    const source = readFileSync(
      join(process.cwd(), 'scripts', 'data', 'brazuerao-history.ts'),
      'utf8'
    )
    expect(source).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/)
  })

  // The e-mails file is local-only (gitignored), so CI skips this check.
  it.skipIf(!PARTICIPANT_EMAILS)(
    'todo participante tem entrada no arquivo de e-mails',
    () => {
      const participants = new Set(HISTORY.flatMap((y) => Object.keys(y.bets)))
      participants.forEach((participant) =>
        expect(PARTICIPANT_EMAILS).toHaveProperty(participant)
      )
    }
  )

  it('todas as apostas da planilha são válidas', () => {
    expect(HISTORY.flatMap(problemsOf)).toEqual([])
  })
})

describe('regra antiga (campeão = 5) reproduz o app antigo', () => {
  it.each(HISTORY.map((y) => [y.year] as const))(
    '%i: mesmo total do cálculo antigo em todas as apostas',
    (year) => {
      const data = validateYear(yearData(year), TEAM_ALIASES)
      const ranking = scoreYear(data, rulesFor(year), 'g1', identity)

      data.bets.forEach(({ participant, predictions }) => {
        const entry = ranking.find((e) => e.username === participant)!
        expect(entry.totalScore, `${year} ${participant}`).toBe(
          legacyScore(yearData(year).standings, predictions)
        )
      })
    }
  )
})

describe('withRuleOverrides / unknownRuleTypes', () => {
  it('aplica só os tipos listados e não altera a lista original', () => {
    const rules = defaultRules()
    const changed = withRuleOverrides(rules, {
      [RuleTypeEnum.champion]: { cumulative: true },
      [RuleTypeEnum.zone]: { points: 2 },
    })

    expect(changed.map((r) => [r.points, !!r.cumulative])).toEqual([
      [3, true],
      [2, false],
      [2, false],
    ])
    expect(rules.some((r) => r.cumulative)).toBe(false)
    expect(withRuleOverrides(rules, undefined)).toBe(rules)
  })

  it('aponta tipo de regra que o grupo não tem', () => {
    expect(
      unknownRuleTypes(defaultRules(), { EXACT_CHAMPIOM: { points: 5 } })
    ).toEqual(['EXACT_CHAMPIOM'])
  })
})

describe('validateYear', () => {
  const tiny = (bets: Record<string, string[]>): HistoryYear => ({
    year: 2099,
    standings: ['Atlético-MG', 'Vitória', 'Palmeiras', 'Santos'],
    bets,
  })

  it('resolve apelidos, acentos e maiúsculas para a grafia da tabela', () => {
    const result = validateYear(
      tiny({
        X: ['Galo', 'Fatal Model Vitória #Tadala', 'palmeiras', 'SANTOS'],
      }),
      TEAM_ALIASES
    )
    expect(result.bets[0].predictions).toEqual([
      'Atlético-MG',
      'Vitória',
      'Palmeiras',
      'Santos',
    ])
  })

  it('aponta time repetido, desconhecido e faltante de uma vez', () => {
    const problems = problemsOf(
      tiny({ X: ['Galo', 'Atlético/MG', 'Flamengo', 'Santos'] })
    )
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Atlético-MG repetido (1º e 2º)'),
        expect.stringContaining('"Flamengo" (3º) não disputou 2099'),
        expect.stringContaining('faltando Vitória, Palmeiras'),
      ])
    )
  })

  it('apelido de time que não disputou o ano não é aceito', () => {
    const problems = problemsOf(
      tiny({ X: ['América', 'Vitória', 'Palmeiras', 'Santos'] })
    )
    expect(problems).toEqual(
      expect.arrayContaining([expect.stringContaining('"América" (1º)')])
    )
  })

  it('rejeita pontos inválidos em rulePoints', () => {
    const problems = problemsOf({
      ...tiny({}),
      ruleOverrides: { [RuleTypeEnum.champion]: { points: -1 } },
    })
    expect(problems).toEqual([
      expect.stringContaining('pontos inválidos para EXACT_CHAMPION'),
    ])
  })
})

describe('scoreYear (2023, campeão cumulativo)', () => {
  const ranking = scoreYear(
    validateYear(yearData(2023), TEAM_ALIASES),
    rulesFor(2023),
    'g1',
    identity
  )
  const byName = new Map(ranking.map((entry) => [entry.username, entry]))

  it('Ailton: campeão 3 + 3 posições exatas com o Palmeiras (6) + 13 na zona = 22', () => {
    const ailton = byName.get('Ailton')!
    expect(ailton.score.map((s) => s.score)).toEqual([3, 6, 13])
    expect(ailton.score[1].teams).toContain('Palmeiras')
    expect(ailton.totalScore).toBe(22)
  })

  it('Bruno: campeão 3 + só o Palmeiras exato (2) + 11 na zona = 16', () => {
    const bruno = byName.get('Bruno')!
    expect(bruno.score.map((s) => s.score)).toEqual([3, 2, 11])
    expect(bruno.totalScore).toBe(16)
  })
})

describe('grupo Brazuerao - Damas TDT (só quem aposta; Bruno só administra)', () => {
  const PLAYERS = new Set(['Ailton', 'Dedé', 'Anderson', 'Lucas', 'Diego'])

  const load = (year: number) => {
    const { year: data, skipped } = filterParticipants(
      validateYear(yearData(year), TEAM_ALIASES),
      (participant) => (PLAYERS.has(participant) ? null : 'fora do grupo')
    )
    return {
      skipped: skipped.map((s) => s.participant).sort(),
      rows: scoreYear(data, rulesFor(year), 'g1', identity).map((e) => [
        e.position,
        e.username,
        e.totalScore,
      ]),
    }
  }

  it('2023: sem Bruno; quem acertou o Palmeiras ganha 5', () => {
    const { skipped, rows } = load(2023)
    expect(skipped).toEqual(['Bruno'])
    expect(rows).toEqual([
      [1, 'Ailton', 22],
      [2, 'Dedé', 18],
      [3, 'Lucas', 17],
      [4, 'Anderson', 10],
    ])
  })

  it('2024: ninguém acertou o Botafogo, nada muda', () => {
    const { skipped, rows } = load(2024)
    expect(skipped).toEqual(['Bruno'])
    expect(rows).toEqual([
      [1, 'Anderson', 16],
      [2, 'Dedé', 15], // 0/6/9
      [2, 'Lucas', 15], // 0/6/9: empate completo
      [4, 'Diego', 15], // 0/4/11: menos posições exatas
      [5, 'Ailton', 14],
    ])
  })

  it('2025: quem acertou o Flamengo ganha 5; Diego vira o último', () => {
    const { skipped, rows } = load(2025)
    expect(skipped).toEqual(['Amanda', 'Bruno', 'Eduarda', 'Ellen', 'Kamilla'])
    expect(rows).toEqual([
      [1, 'Dedé', 20],
      [2, 'Anderson', 19],
      [3, 'Ailton', 18],
      [4, 'Lucas', 17],
      [5, 'Diego', 16],
    ])
  })
})

describe('resolveExclusions', () => {
  const participants = ['Bruno', 'Dedé', 'Lucas']
  const emails = { Bruno: 'brunoc.15@hotmail.com', Dedé: '', Lucas: '' }

  it('aceita e-mail ou nome, sem diferenciar maiúsculas e acentos', () => {
    const { excluded, unknown } = resolveExclusions(
      [' BrunoC.15@Hotmail.com ', 'dede'],
      participants,
      emails
    )
    expect(Array.from(excluded).sort()).toEqual(['Bruno', 'Dedé'])
    expect(unknown).toEqual([])
  })

  it('devolve o que não reconheceu (erro de digitação)', () => {
    expect(
      resolveExclusions(['bruno@gmail.com'], participants, emails).unknown
    ).toEqual(['bruno@gmail.com'])
  })

  it('sem --exclude ninguém é excluído', () => {
    expect(
      resolveExclusions(['', ' '], participants, emails).excluded.size
    ).toBe(0)
  })
})

describe('sameStandings', () => {
  const table = toStandingsTable([
    'Flamengo',
    'Palmeiras',
    'Cruzeiro',
    'Mirassol',
  ])

  it('mesma tabela com grafia/escudos diferentes: igual', () => {
    const stored = table.map((team) => ({
      ...team,
      name: team.name.toUpperCase(),
      shield: 'https://escudo.svg',
    }))
    expect(sameStandings(stored, table)).toBe(true)
  })

  it('posições trocadas, tamanho diferente ou valor inválido: diferente', () => {
    const swapped = [table[1], table[0], table[2], table[3]].map((team, i) => ({
      ...team,
      position: i + 1,
    }))
    expect(sameStandings(swapped, table)).toBe(false)
    expect(sameStandings(table.slice(0, 3), table)).toBe(false)
    expect(sameStandings(null, table)).toBe(false)
  })
})
