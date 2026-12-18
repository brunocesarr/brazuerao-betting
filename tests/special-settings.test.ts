import { parseSpecialSettings } from '@/lib/special-settings'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

const ok = (body: unknown) => {
  const parsed = parseSpecialSettings(body)
  if (!parsed.ok) throw new Error('expected valid')
  return parsed.settings
}

describe('parseSpecialSettings', () => {
  it('returns undefined when no extra-rule field was sent (leave as is)', () => {
    expect(ok({ name: 'Bolão' })).toBeUndefined()
    expect(ok(null)).toBeUndefined()
  })

  it('maps the request fields to settings, only the ones sent', () => {
    expect(ok({ kamikazeRuleEnabled: true, kamikazeMultiplier: 5 })).toEqual({
      kamikaze: true,
      kamikazeMultiplier: 5,
    })
    expect(ok({ bonusPoints: null, kamikazePenalty: 0 })).toEqual({
      bonusPoints: null,
      kamikazePenalty: 0,
    })
  })

  it.each([
    [{ kamikazeMultiplier: 1 }],
    [{ kamikazeMultiplier: 11 }],
    [{ kamikazeMultiplier: 2.5 }],
    [{ kamikazePenalty: -1 }],
    [{ kamikazePenalty: 101 }],
    [{ bonusPoints: -3 }],
    [{ bonusRuleEnabled: 'yes' }],
  ])('rejects %j', (body) => {
    expect(parseSpecialSettings(body).ok).toBe(false)
  })
})
