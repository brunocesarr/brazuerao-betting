import { timeZoneOffsetMinutes, zonedDateTimeToUtc } from '@/lib/timezone'
import { describe, expect, it } from 'vitest'

describe('timezone', () => {
  it('default deadline: Jan 28 17:59:59 Brasília = 20:59:59 UTC', () => {
    const utc = zonedDateTimeToUtc({
      year: 2027,
      month: 1,
      day: 28,
      hour: 17,
      minute: 59,
      second: 59,
    })
    expect(utc.toISOString()).toBe('2027-01-28T20:59:59.000Z')
  })

  it('Brasília offset is -180 minutes', () => {
    expect(timeZoneOffsetMinutes(new Date('2026-12-13T12:00:00Z'))).toBe(-180)
  })
})
