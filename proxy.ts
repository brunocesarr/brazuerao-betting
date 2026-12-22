import { getToken } from 'next-auth/jwt'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

// ============================================================================
// CONFIGURAÇÃO
// ============================================================================

/** Rotas que exigem sessão (a rota e tudo abaixo dela). */
const PROTECTED_ROUTES = ['/betting', '/user'] as const

const LOGIN_PATH = '/login'

const matchesRoute = (pathname: string, route: string) =>
  pathname === route || pathname.startsWith(`${route}/`)

const isProtectedRoute = (pathname: string) =>
  PROTECTED_ROUTES.some((route) => matchesRoute(pathname, route))

const redirectToLogin = (request: NextRequest) => {
  const { pathname, search } = request.nextUrl
  const loginUrl = new URL(LOGIN_PATH, request.url)
  // Caminho relativo apenas: evita open redirect via callbackUrl.
  loginUrl.searchParams.set('callbackUrl', `${pathname}${search}`)
  return NextResponse.redirect(loginUrl)
}

// ============================================================================
// PROXY (Next.js 16 — antigo middleware)
// ============================================================================

/**
 * Bloqueia páginas protegidas para quem não tem sessão, antes de renderizar.
 * As rotas de API continuam validando a sessão em cada handler; o proxy é só
 * a primeira barreira, nunca a única.
 *
 * IMPORTANTE: este arquivo precisa ficar na raiz do projeto (mesmo nível de
 * `app/`). Dentro de `app/` o Next.js não o reconhece e ele nunca executa.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (!isProtectedRoute(pathname)) {
    return NextResponse.next()
  }

  try {
    const token = await getToken({
      req: request,
      secret: process.env.NEXTAUTH_SECRET,
    })

    // Revoked sessions (password changed elsewhere) count as signed out.
    if (!token || token.revoked) return redirectToLogin(request)

    const response = NextResponse.next()
    // Páginas autenticadas não devem ficar em cache compartilhado.
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch (error) {
    console.error('[proxy] Erro ao verificar token:', error)
    return redirectToLogin(request)
  }
}

// ============================================================================
// MATCHER
// ============================================================================

export const config = {
  matcher: [
    /*
     * Só as áreas protegidas passam pelo proxy. API, assets e páginas
     * públicas (/, /login, /register, /leaderboard, /rules...) ficam de fora.
     */
    '/betting/:path*',
    '/user/:path*',
  ],
}
