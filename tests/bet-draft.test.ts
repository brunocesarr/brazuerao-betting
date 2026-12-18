import {
  applyDraftOrder,
  DRAFT_MAX_AGE_MS,
  draftKey,
  moveToIndex,
  parseDraft,
  sameOrder,
} from '@/lib/bet-draft'
import { formatCountdown } from '@/lib/hooks/useCountdown'
import { describe, expect, it } from 'vitest'

const rows = ['Flamengo', 'Palmeiras', 'Santos', 'Bahia'].map(
  (teamName, i) => ({
    teamName,
    position: i + 1,
  })
)

describe('bet draft', () => {
  it('keys drafts per user, season and group', () => {
    expect(draftKey('u1', 2027, null)).not.toBe(draftKey('u1', 2027, 'g1'))
    expect(draftKey('u1', 2027, 'g1')).not.toBe(draftKey('u2', 2027, 'g1'))
    expect(draftKey('u1', 2027, 'g1')).not.toBe(draftKey('u1', 2028, 'g1'))
  })

  it('parses valid drafts and rejects junk or stale ones', () => {
    const now = 1_000_000_000_000
    const raw = JSON.stringify({ teams: ['A', 'B'], savedAt: now - 1000 })
    expect(parseDraft(raw, now)?.teams).toEqual(['A', 'B'])
    expect(parseDraft(null, now)).toBeNull()
    expect(parseDraft('{oops', now)).toBeNull()
    expect(
      parseDraft(JSON.stringify({ teams: [1], savedAt: now }), now)
    ).toBeNull()
    expect(
      parseDraft(
        JSON.stringify({ teams: ['A'], savedAt: now - DRAFT_MAX_AGE_MS - 1 }),
        now
      )
    ).toBeNull()
  })

  it('applies a draft order and renumbers positions', () => {
    const out = applyDraftOrder(rows, [
      'Bahia',
      'Santos',
      'Palmeiras',
      'Flamengo',
    ])
    expect(out?.map((p) => [p.teamName, p.position])).toEqual([
      ['Bahia', 1],
      ['Santos', 2],
      ['Palmeiras', 3],
      ['Flamengo', 4],
    ])
  })

  it('ignores accents and case when matching names', () => {
    expect(
      applyDraftOrder(rows, ['bahia', 'SANTOS', 'palmeiras', 'flamengo'])
    ).not.toBeNull()
  })

  it('refuses a draft whose teams differ from the current list', () => {
    expect(applyDraftOrder(rows, ['Bahia', 'Santos', 'Palmeiras'])).toBeNull()
    expect(
      applyDraftOrder(rows, ['Bahia', 'Santos', 'Palmeiras', 'Vasco'])
    ).toBeNull()
    expect(
      applyDraftOrder(rows, ['Bahia', 'Bahia', 'Palmeiras', 'Flamengo'])
    ).toBeNull()
  })

  it('sameOrder compares by position', () => {
    expect(sameOrder(['a', 'b'], ['a', 'b'])).toBe(true)
    expect(sameOrder(['a', 'b'], ['b', 'a'])).toBe(false)
  })
})

describe('moveToIndex', () => {
  it('moves up and down and renumbers', () => {
    expect(moveToIndex(rows, 3, 0).map((p) => p.teamName)).toEqual([
      'Bahia',
      'Flamengo',
      'Palmeiras',
      'Santos',
    ])
    const down = moveToIndex(rows, 0, 2)
    expect(down.map((p) => p.teamName)).toEqual([
      'Palmeiras',
      'Santos',
      'Flamengo',
      'Bahia',
    ])
    expect(down.map((p) => p.position)).toEqual([1, 2, 3, 4])
  })

  it('is a no-op for the same or invalid index', () => {
    expect(moveToIndex(rows, 1, 1)).toBe(rows)
    expect(moveToIndex(rows, 9, 0)).toBe(rows)
  })
})

describe('formatCountdown', () => {
  const H = 3_600_000
  it('formats days, hours and minutes', () => {
    expect(formatCountdown(3 * 24 * H + 4 * H)?.label).toBe('3d 4h')
    expect(formatCountdown(5 * H + 10 * 60_000)?.label).toBe('5h 10min')
    expect(formatCountdown(30_000)?.label).toBe('1min')
  })
  it('is null once passed and urgent under 48h', () => {
    expect(formatCountdown(0)).toBeNull()
    expect(formatCountdown(47 * H)?.urgent).toBe(true)
    expect(formatCountdown(49 * H)?.urgent).toBe(false)
  })
})
