const DEFAULT_CALLBACK = '/user/profile'

/**
 * Post-login destination from `?callbackUrl=`, limited to same-origin paths
 * (prevents open redirects).
 *
 * Checking the parsed URL's origin is not enough: `/.//evil.com` resolves to
 * the same origin with the pathname `//evil.com`, which the router then
 * follows as a protocol-relative URL to another site. So the resulting path
 * must start with exactly one `/` and never with `//` or `/\`.
 */
export function safeCallback(
  raw: string | null | undefined,
  origin: string,
  fallback: string = DEFAULT_CALLBACK
): string {
  if (!raw) return fallback
  try {
    const url = new URL(raw, origin)
    if (url.origin !== origin) return fallback

    const path = `${url.pathname}${url.search}${url.hash}`
    if (
      !path.startsWith('/') ||
      path.startsWith('//') ||
      path.startsWith('/\\')
    )
      return fallback
    if (
      url.pathname.startsWith('/login') ||
      url.pathname.startsWith('/register')
    )
      return fallback
    return path
  } catch {
    return fallback
  }
}
