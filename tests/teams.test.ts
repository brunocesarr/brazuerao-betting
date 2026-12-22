import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    team: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  }
  return {
    tx,
    prisma: {
      team: { findMany: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    },
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))

import {
  cleanAliases,
  ensureTeamAliases,
  findTeamConflict,
  saveTeam,
  slugify,
  TeamConflictError,
} from '@/lib/teams'
import {
  isBetOutdated,
  normalizeTeamName,
  registerTeamAliases,
} from '@/utils/team-name.utils'
import { planTeamSeed } from '@/utils/team-seed.utils'

afterEach(() => registerTeamAliases([]))

describe('runtime aliases (Team table) on top of the built-in list', () => {
  it('a registered alias folds into the canonical name', () => {
    expect(normalizeTeamName('Mirassol FC')).toBe('mirassol fc')
    registerTeamAliases([['Mirassol FC', 'Mirassol']])
    expect(normalizeTeamName('Mirassol FC')).toBe('mirassol')
    expect(isBetOutdated(['Mirassol FC'], ['Mirassol'])).toBe(false)
  })

  it('the built-in list keeps working without the database', () => {
    registerTeamAliases([])
    expect(normalizeTeamName('Athletico Paranaense')).toBe('athletico pr')
  })

  it('ensureTeamAliases loads the table and never throws', async () => {
    mocks.prisma.team.findMany.mockResolvedValue([
      { name: 'Mirassol', aliases: ['Mirassol FC'] },
    ])
    await ensureTeamAliases(true)
    expect(normalizeTeamName('mirassol-fc')).toBe('mirassol')

    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.prisma.team.findMany.mockRejectedValue(new Error('db down'))
    await expect(ensureTeamAliases(true)).resolves.toBeUndefined()
    // The last good list stays.
    expect(normalizeTeamName('mirassol-fc')).toBe('mirassol')
  })
})

describe('team validation', () => {
  it('slug from the name', () => {
    expect(slugify('Athletico-PR')).toBe('athletico-pr')
    expect(slugify('São Paulo')).toBe('sao-paulo')
  })

  it('cleans aliases: trims, drops duplicates and the own name', () => {
    expect(
      cleanAliases('Vasco', [' Vasco da Gama ', 'vasco da gama', 'VASCO', ''])
    ).toEqual(['Vasco da Gama'])
  })

  it('an alias can never belong to two clubs', () => {
    const others = [{ name: 'Atlético-MG', aliases: ['Galo'] }]
    expect(
      findTeamConflict({ name: 'Atlético-GO', aliases: ['galo'] }, others)
    ).toMatch(/Atlético-MG/)
    expect(
      findTeamConflict({ name: 'Atletico MG', aliases: [] }, others)
    ).toMatch(/Atlético-MG/)
    expect(
      findTeamConflict({ name: 'Goiás', aliases: ['Esmeraldino'] }, others)
    ).toBeNull()
  })

  it('nor take a built-in alias of another club', () => {
    expect(
      findTeamConflict({ name: 'Paraná', aliases: ['Atlético Paranaense'] }, [])
    ).toMatch(/Athletico-PR/)
    // Its own built-in aliases are fine.
    expect(
      findTeamConflict(
        { name: 'Athletico-PR', aliases: ['Atlético Paranaense'] },
        []
      )
    ).toBeNull()
  })

  describe('saveTeam', () => {
    beforeEach(() => {
      vi.clearAllMocks()
      mocks.prisma.team.findMany.mockResolvedValue([])
      mocks.tx.team.findMany.mockResolvedValue([
        { name: 'Vasco', aliases: [], slug: 'vasco', sofascoreId: 1974 },
      ])
      mocks.tx.team.create.mockImplementation(async ({ data }) => ({
        id: 't1',
        ...data,
      }))
    })

    it('creates with a slug and clean aliases', async () => {
      await saveTeam({ name: 'Remo', aliases: ['Clube do Remo', 'remo'] })
      expect(mocks.tx.team.create).toHaveBeenCalledWith({
        data: {
          name: 'Remo',
          slug: 'remo',
          aliases: ['Clube do Remo'],
          sofascoreId: null,
        },
      })
    })

    it('refuses a taken slug or SofaScore id', async () => {
      await expect(saveTeam({ name: 'Vasco', aliases: [] })).rejects.toThrow(
        TeamConflictError
      )
      await expect(
        saveTeam({ name: 'Remo', aliases: [], sofascoreId: 1974 })
      ).rejects.toThrow(/SofaScore/)
      expect(mocks.tx.team.create).not.toHaveBeenCalled()
    })
  })
})

describe('planTeamSeed', () => {
  it('one team per club: built-in canonicals and season names, aliases folded', () => {
    const plan = planTeamSeed(
      [],
      ['Flamengo', 'Athletico Paranaense', 'flamengo', 'Bragantino']
    )
    const names = plan.create.map((team) => team.name)
    expect(names).toContain('Flamengo')
    expect(names).toContain('Athletico-PR')
    expect(names).not.toContain('Athletico Paranaense')
    expect(names.filter((name) => name === 'Bragantino')).toHaveLength(1)
    expect(plan.create.find((t) => t.name === 'Bragantino')?.aliases).toEqual([
      'Red Bull Bragantino',
      'RB Bragantino',
    ])
  })

  it('is additive: existing teams only gain missing built-in aliases', () => {
    const plan = planTeamSeed(
      [
        { id: 'b', name: 'Bragantino', aliases: ['Massa Bruta'] },
        { id: 'f', name: 'Flamengo', aliases: [] },
      ],
      ['Flamengo']
    )
    expect(plan.create.map((team) => team.name)).not.toContain('Flamengo')
    expect(plan.create.map((team) => team.name)).not.toContain('Bragantino')
    expect(plan.addAliases).toContainEqual({
      id: 'b',
      name: 'Bragantino',
      aliases: ['Massa Bruta', 'Red Bull Bragantino', 'RB Bragantino'],
    })
    expect(plan.addAliases.map((team) => team.id)).not.toContain('f')
  })
})
