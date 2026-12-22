import {
  checkSecondHalfSettings,
  isSecondHalfRevealed,
  secondHalfStatus,
} from '@/utils/second-half.utils'
import { describe, expect, it } from 'vitest'

const NOW = new Date('2026-06-01T12:00:00Z')
const MAIN = new Date('2026-03-31T23:59:00Z')
const HALF = new Date('2026-07-31T23:59:00Z')

const state = (overrides = {}) => ({
  enabled: true,
  deadlineAt: HALF,
  mainDeadlineAt: MAIN,
  closedAt: null,
  ...overrides,
})

describe('secondHalfStatus', () => {
  it('off, or on without a deadline: disabled', () => {
    expect(secondHalfStatus(state({ enabled: false }), NOW)).toBe('disabled')
    expect(secondHalfStatus(state({ deadlineAt: null }), NOW)).toBe('disabled')
  })

  it('before the main deadline: upcoming', () => {
    expect(secondHalfStatus(state(), new Date('2026-03-01T00:00:00Z'))).toBe(
      'upcoming'
    )
  })

  it('between the two deadlines: open, and bets stay secret', () => {
    const status = secondHalfStatus(state(), NOW)
    expect(status).toBe('open')
    expect(isSecondHalfRevealed(status)).toBe(false)
  })

  it('after its deadline: locked and revealed', () => {
    const status = secondHalfStatus(state(), new Date('2026-08-10T00:00:00Z'))
    expect(status).toBe('locked')
    expect(isSecondHalfRevealed(status)).toBe(true)
  })

  it('season frozen: closed, whatever the dates say', () => {
    expect(
      secondHalfStatus(state({ closedAt: new Date('2026-12-10') }), NOW)
    ).toBe('closed')
  })
})

describe('checkSecondHalfSettings', () => {
  const current = (overrides = {}) => ({
    enabled: false,
    deadlineAt: null,
    mainDeadlineAt: MAIN,
    closedAt: null,
    ...overrides,
  })

  it('nothing changed: fine, even when locked', () => {
    expect(
      checkSecondHalfSettings(
        current({ enabled: true, deadlineAt: MAIN, closedAt: new Date() }),
        { enabled: true, deadlineAt: MAIN },
        2026,
        NOW
      )
    ).toBeNull()
  })

  it('turns on with a valid deadline (after the main one)', () => {
    expect(
      checkSecondHalfSettings(
        current(),
        { enabled: true, deadlineAt: HALF },
        2026,
        NOW
      )
    ).toBeNull()
  })

  it('turning on needs a deadline in the future, after the main one, in the season year', () => {
    const wanted = (deadlineAt: Date | null) =>
      checkSecondHalfSettings(
        current({ mainDeadlineAt: new Date('2026-06-20T00:00:00Z') }),
        { enabled: true, deadlineAt },
        2026,
        NOW
      )
    expect(wanted(null)).toBe('DEADLINE_REQUIRED')
    expect(wanted(new Date('2026-05-01T00:00:00Z'))).toBe('DEADLINE_PAST')
    expect(wanted(new Date('2026-06-10T00:00:00Z'))).toBe(
      'DEADLINE_BEFORE_MAIN'
    )
    expect(wanted(new Date('2027-01-02T00:00:00Z'))).toBe(
      'DEADLINE_AFTER_SEASON'
    )
  })

  it('locks once its own deadline passed (bets revealed) or the season is frozen', () => {
    const past = new Date('2026-05-01T00:00:00Z')
    expect(
      checkSecondHalfSettings(
        current({ enabled: true, deadlineAt: past }),
        { enabled: false, deadlineAt: past },
        2026,
        NOW
      )
    ).toBe('LOCKED')
    expect(
      checkSecondHalfSettings(
        current({ closedAt: new Date() }),
        { enabled: true, deadlineAt: HALF },
        2026,
        NOW
      )
    ).toBe('LOCKED')
  })

  it('a past deadline left from when it was off does not lock it', () => {
    expect(
      checkSecondHalfSettings(
        current({ enabled: false, deadlineAt: new Date('2026-05-01') }),
        { enabled: true, deadlineAt: HALF },
        2026,
        NOW
      )
    ).toBeNull()
  })

  it('turning off needs no date', () => {
    expect(
      checkSecondHalfSettings(
        current({ enabled: true, deadlineAt: HALF }),
        { enabled: false, deadlineAt: HALF },
        2026,
        NOW
      )
    ).toBeNull()
  })
})
