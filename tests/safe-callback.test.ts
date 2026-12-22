import { safeCallback } from '@/lib/safe-callback'
import { describe, expect, it } from 'vitest'

const ORIGIN = 'https://brazuerao.app'

describe('safeCallback', () => {
  it('keeps same-origin paths with query and hash', () => {
    expect(safeCallback('/join/abc?x=1#top', ORIGIN)).toBe('/join/abc?x=1#top')
  })

  it('falls back when missing', () => {
    expect(safeCallback(null, ORIGIN)).toBe('/user/profile')
    expect(safeCallback('', ORIGIN)).toBe('/user/profile')
  })

  it.each([
    'https://evil.com',
    '//evil.com',
    '/.//evil.com',
    '/./\\evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    'javascript:alert(1)',
  ])('rejects external destination %s', (raw) => {
    const result = safeCallback(raw, ORIGIN)
    expect(result.startsWith('//')).toBe(false)
    expect(result.startsWith('/\\')).toBe(false)
    expect(new URL(result, ORIGIN).origin).toBe(ORIGIN)
  })

  it('does not loop back to login or register', () => {
    expect(safeCallback('/login?x=1', ORIGIN)).toBe('/user/profile')
    expect(safeCallback('/register', ORIGIN)).toBe('/user/profile')
  })
})
