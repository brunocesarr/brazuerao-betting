import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEAM_NAMES } from './fixtures'

const mocks = vi.hoisted(() => ({ get: vi.fn(), sendOpsAlert: vi.fn() }))

vi.mock('axios', () => ({
  default: { create: () => ({ get: mocks.get }), isAxiosError: () => false },
}))
vi.mock('@/lib/ops-alert', () => ({ sendOpsAlert: mocks.sendOpsAlert }))

const page = (played: number) =>
  `const classificacao = ${JSON.stringify({
    classificacao: TEAM_NAMES.map((nome_popular, i) => ({
      ordem: i + 1,
      jogos: played,
      nome_popular,
    })),
  })};`

const DAY = 24 * 60 * 60 * 1000

describe('fetchGloboStandings: stale fallback is bounded', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-06-01T12:00:00Z'))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.get.mockReset()
    mocks.sendOpsAlert.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('serves the last table when the source fails shortly after', async () => {
    const { fetchGloboStandings } = await import('@/lib/globo-esporte')
    mocks.get.mockResolvedValueOnce({ data: page(10) })
    await fetchGloboStandings()

    vi.setSystemTime(Date.now() + 2 * DAY)
    mocks.get.mockRejectedValueOnce(new Error('GE down'))
    const table = await fetchGloboStandings()
    expect(table[0].played).toBe(10)
    expect(mocks.sendOpsAlert).toHaveBeenCalled()
  })

  it('stops serving it once it is older than a week', async () => {
    const { fetchGloboStandings } = await import('@/lib/globo-esporte')
    mocks.get.mockResolvedValueOnce({ data: page(10) })
    await fetchGloboStandings()

    vi.setSystemTime(Date.now() + 8 * DAY)
    mocks.get.mockRejectedValueOnce(new Error('GE down'))
    await expect(fetchGloboStandings()).rejects.toThrow('GE down')
  })
})
