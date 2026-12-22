/**
 * Client-side cache in localStorage, with expiration.
 *
 * Only public, non-personal data is stored here (standings, rules, group
 * roles, request statuses). It used to be "encrypted" with crypto-js, but the
 * key shipped to the browser (NEXT_PUBLIC_*), so it protected nothing and cost
 * a dependency. Values are now plain JSON; old encrypted entries fail to parse
 * and are discarded on first read, then fetched again.
 */

// ============================================================================
// TYPES
// ============================================================================

interface StoredValue<T> {
  value: T
  date: string
}

interface LocalStorageConfig {
  defaultTTL: number // Time to live in seconds
}

// ============================================================================
// CONSTANTS
// ============================================================================

const CONFIG: LocalStorageConfig = {
  defaultTTL: 2 * 60 * 60, // 2 hours
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Parses a stored entry. Anything that is not a `{ value, date }` object
 * (including entries left by the old encrypted format) is rejected.
 */
function parseStored<T>(raw: string): StoredValue<T> {
  const parsed: unknown = JSON.parse(raw)
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('date' in parsed) ||
    !('value' in parsed)
  ) {
    throw new Error('Unexpected stored value format')
  }
  return parsed as StoredValue<T>
}

/**
 * True once `ttlSeconds` have passed since the value was stored.
 * Invalid dates count as expired, so corrupted entries are refreshed.
 *
 * (The previous check compared the stored date against "now + ttl", which a
 * past date can never exceed: nothing ever expired.)
 */
function isExpired(storedDate: string, ttlSeconds: number): boolean {
  const storedTime = new Date(storedDate).getTime()
  if (Number.isNaN(storedTime)) return true

  return Date.now() - storedTime >= ttlSeconds * 1000
}

// ============================================================================
// STORAGE SERVICE
// ============================================================================

/**
 * Get item from localStorage with expiration check
 */
function getItem<T = unknown>(
  key: string,
  validStorageTimeInSeconds: number = CONFIG.defaultTTL
): T | null {
  try {
    if (typeof window === 'undefined') {
      return null
    }

    const rawItem = localStorage.getItem(key)

    if (!rawItem) {
      return null
    }

    const storedValue = parseStored<T>(rawItem)

    // Check expiration
    if (isExpired(storedValue.date, validStorageTimeInSeconds)) {
      localStorage.removeItem(key)
      return null
    }

    return storedValue.value
  } catch (error) {
    console.error(`[LocalStorage] Error getting item "${key}":`, error)
    // Clean up corrupted data
    localStorage.removeItem(key)
    return null
  }
}

/**
 * Set item in localStorage
 */
function setItem<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined') {
      return
    }

    const storedValue: StoredValue<T> = {
      value,
      date: new Date().toISOString(),
    }

    localStorage.setItem(key, JSON.stringify(storedValue))
  } catch (error) {
    console.error(`[LocalStorage] Error setting item "${key}":`, error)
  }
}

/**
 * Remove item from localStorage
 */
function deleteItem(key: string): void {
  try {
    if (typeof window === 'undefined') {
      return
    }

    localStorage.removeItem(key)
  } catch (error) {
    console.error(`[LocalStorage] Error deleting item "${key}":`, error)
  }
}

/**
 * Clear all items from localStorage
 */
function clear(): void {
  try {
    if (typeof window === 'undefined') {
      return
    }

    localStorage.clear()
  } catch (error) {
    console.error('[LocalStorage] Error clearing storage:', error)
  }
}

/**
 * Check if item exists
 */
function hasItem(key: string): boolean {
  try {
    if (typeof window === 'undefined') {
      return false
    }

    return localStorage.getItem(key) !== null
  } catch {
    return false
  }
}

/**
 * Get item without expiration check
 */
function getItemRaw<T = unknown>(key: string): T | null {
  try {
    if (typeof window === 'undefined') {
      return null
    }

    const rawItem = localStorage.getItem(key)

    if (!rawItem) {
      return null
    }

    return parseStored<T>(rawItem).value
  } catch (error) {
    console.error(`[LocalStorage] Error getting raw item "${key}":`, error)
    return null
  }
}

// ============================================================================
// EXPORTS
// ============================================================================

const localStorageService = {
  getItem,
  setItem,
  deleteItem,
  clear,
  hasItem,
  getItemRaw,
}

export default localStorageService

// Named exports for convenience
export { clear, deleteItem, getItem, hasItem, setItem }
