'use client'

import { useSession } from 'next-auth/react'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

interface UseRequireAuthOptions {
  redirectTo?: string
  redirectIfFound?: boolean
}

/** Hard navigation only if the client-side redirect did not happen. */
const HARD_REDIRECT_FALLBACK_MS = 1500

/**
 * Hook para proteger páginas client-side
 * Redireciona usuários não autenticados (ou autenticados, com redirectIfFound)
 */
export function useRequireAuth(options: UseRequireAuthOptions = {}) {
  const { redirectTo = '/login', redirectIfFound = false } = options
  const router = useRouter()
  const pathname = usePathname()
  const { status } = useSession()
  const redirecting = useRef(false)

  useEffect(() => {
    // Aguardar verificação de sessão
    if (status === 'loading') return

    const shouldRedirect = redirectIfFound
      ? status === 'authenticated'
      : status === 'unauthenticated'

    if (!shouldRedirect) {
      redirecting.current = false
      return
    }

    const targetPath = redirectTo.split('?')[0]
    if (redirecting.current || pathname === targetPath) return

    redirecting.current = true
    router.replace(redirectTo)

    // Fallback: só força o reload se o router não saiu da página.
    const originPath = pathname
    const timer = setTimeout(() => {
      if (window.location.pathname === originPath) {
        window.location.href = redirectTo
      }
    }, HARD_REDIRECT_FALLBACK_MS)

    return () => clearTimeout(timer)
  }, [status, redirectTo, redirectIfFound, router, pathname])

  return {
    isAuthenticated: status === 'authenticated',
  }
}
