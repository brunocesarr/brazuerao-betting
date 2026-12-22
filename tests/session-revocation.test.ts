import {
  CHECK_INTERVAL_MS,
  checkSession,
  type SessionToken,
  startSession,
} from '@/lib/session-revocation'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const LOGIN = Date.parse('2027-03-01T12:00:00Z')
const later = (ms: number) => LOGIN + ms
const loggedIn = (): SessionToken => startSession({ id: 'u1' }, LOGIN)

describe('session revocation', () => {
  const load = vi.fn()

  beforeEach(() => {
    load.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('does not read the database within the check interval', async () => {
    const token = await checkSession(loggedIn(), load, later(60_000))
    expect(load).not.toHaveBeenCalled()
    expect(token.revoked).toBeUndefined()
  })

  it('keeps a session when the password did not change', async () => {
    load.mockResolvedValue({ passwordChangedAt: null })
    const token = await checkSession(
      loggedIn(),
      load,
      later(CHECK_INTERVAL_MS + 1)
    )
    expect(token.revoked).toBeUndefined()
    expect(token.checkedAt).toBe(later(CHECK_INTERVAL_MS + 1))
  })

  it('revokes a session opened before a password change', async () => {
    load.mockResolvedValue({ passwordChangedAt: new Date(later(1000)) })
    const token = await checkSession(
      loggedIn(),
      load,
      later(CHECK_INTERVAL_MS + 1)
    )
    expect(token.revoked).toBe(true)
  })

  it('keeps the session opened after the change', async () => {
    load.mockResolvedValue({ passwordChangedAt: new Date(LOGIN - 1000) })
    const token = await checkSession(
      loggedIn(),
      load,
      later(CHECK_INTERVAL_MS + 1)
    )
    expect(token.revoked).toBeUndefined()
  })

  it('revokes the session of a deleted account', async () => {
    load.mockResolvedValue(null)
    const token = await checkSession(
      loggedIn(),
      load,
      later(CHECK_INTERVAL_MS + 1)
    )
    expect(token.revoked).toBe(true)
  })

  it('old tokens (no login time) are revoked by any recorded change', async () => {
    load.mockResolvedValue({ passwordChangedAt: new Date(LOGIN) })
    const token = await checkSession({ id: 'u1' }, load, LOGIN)
    expect(token.revoked).toBe(true)
  })

  it('a database failure never revokes', async () => {
    load.mockRejectedValue(new Error('db down'))
    const token = await checkSession(
      loggedIn(),
      load,
      later(CHECK_INTERVAL_MS + 1)
    )
    expect(token.revoked).toBeUndefined()
  })

  it('a revoked session stays revoked until a new login', async () => {
    const token = await checkSession(
      { id: 'u1', revoked: true },
      load,
      later(CHECK_INTERVAL_MS + 1)
    )
    expect(token.revoked).toBe(true)
    expect(load).not.toHaveBeenCalled()
    expect(startSession(token, later(10)).revoked).toBeUndefined()
  })
})
