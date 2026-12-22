import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import localStorageService from '@/services/local-storage.service'

class MemoryStorage {
  private data = new Map<string, string>()
  getItem(key: string) {
    return this.data.has(key) ? this.data.get(key)! : null
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
  clear() {
    this.data.clear()
  }
}

describe('localStorageService', () => {
  let storage: MemoryStorage

  beforeEach(() => {
    storage = new MemoryStorage()
    vi.stubGlobal('window', {})
    vi.stubGlobal('localStorage', storage)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('stores plain JSON and reads it back', () => {
    localStorageService.setItem('k', [{ team: 'Bahia', position: 1 }])

    expect(JSON.parse(storage.getItem('k')!).value).toEqual([
      { team: 'Bahia', position: 1 },
    ])
    expect(localStorageService.getItem('k')).toEqual([
      { team: 'Bahia', position: 1 },
    ])
  })

  it('expires entries after the TTL and removes them', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'))
    localStorageService.setItem('k', 1)

    vi.setSystemTime(new Date('2026-06-01T12:00:59Z'))
    expect(localStorageService.getItem('k', 60)).toBe(1)

    vi.setSystemTime(new Date('2026-06-01T12:01:00Z'))
    expect(localStorageService.getItem('k', 60)).toBeNull()
    expect(storage.getItem('k')).toBeNull()
  })

  it('discards entries left by the old encrypted format', () => {
    storage.setItem('k', 'U2FsdGVkX1+abc123encrypted==')

    expect(localStorageService.getItem('k')).toBeNull()
    expect(storage.getItem('k')).toBeNull()
  })

  it('discards JSON that is not a stored entry', () => {
    storage.setItem('k', '42')

    expect(localStorageService.getItem('k')).toBeNull()
    expect(storage.getItem('k')).toBeNull()
  })

  it('does nothing on the server', () => {
    vi.stubGlobal('window', undefined)

    localStorageService.setItem('k', 1)

    expect(storage.getItem('k')).toBeNull()
    expect(localStorageService.getItem('k')).toBeNull()
  })
})
