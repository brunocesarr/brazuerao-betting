import { type JWT } from 'next-auth/jwt'

/**
 * Sessions are JWTs (30 days), so the server keeps no list to delete from.
 * Instead each token records when its login happened (`authAt`), and it is
 * revoked once the account's password changed after that, or the account
 * no longer exists. The database is read at most once per
 * CHECK_INTERVAL_MS per session, not on every request.
 */
export const CHECK_INTERVAL_MS = 5 * 60 * 1000

export interface SessionToken extends JWT {
  id?: string
  /** Login time (ms). Missing on tokens issued before this check existed. */
  authAt?: number
  /** Last time the account was checked (ms). */
  checkedAt?: number
  /** Set once revoked; the session callback then answers "no session". */
  revoked?: boolean
}

export type LoadAccount = (
  userId: string
) => Promise<{ passwordChangedAt: Date | null } | null>

/** Marks a fresh login. */
export function startSession(token: SessionToken, now = Date.now()) {
  token.authAt = now
  token.checkedAt = now
  delete token.revoked
  return token
}

/**
 * Returns the token, flagged `revoked` when its session must end. A failed
 * database read never revokes (the check is retried on the next request).
 */
export async function checkSession(
  token: SessionToken,
  loadAccount: LoadAccount,
  now = Date.now()
): Promise<SessionToken> {
  if (token.revoked || !token.id) return token
  if (token.checkedAt && now - token.checkedAt < CHECK_INTERVAL_MS) {
    return token
  }

  let account: Awaited<ReturnType<LoadAccount>>
  try {
    account = await loadAccount(token.id)
  } catch (error) {
    console.error('[session] revocation check failed', error)
    return token
  }

  const changedAt = account?.passwordChangedAt?.getTime()
  // Tokens from before this check have no authAt: any recorded change
  // happened after the column existed, so it may be newer than them.
  const loginAt = token.authAt ?? 0
  if (!account || (changedAt !== undefined && changedAt > loginAt)) {
    token.revoked = true
    return token
  }

  token.checkedAt = now
  return token
}
