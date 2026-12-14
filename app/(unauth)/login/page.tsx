'use client'

import { AuthAlert } from '@/components/auth/AuthAlert'
import { AuthField } from '@/components/auth/AuthField'
import AuthShell from '@/components/auth/AuthShell'
import { LoadingState } from '@/components/shared/LoadingState'
import {
  INVALID_CREDENTIALS,
  TOO_MANY_ATTEMPTS,
} from '@/constants/auth.constants'
import { ArrowRight, Loader2, Lock, Mail } from 'lucide-react'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useRef, useState } from 'react'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Only same-origin paths are accepted as a post-login destination
 * (prevents open redirects through ?callbackUrl=).
 */
function safeCallback(raw: string | null): string {
  const fallback = '/user/profile'
  if (!raw || typeof window === 'undefined') return fallback
  try {
    const url = new URL(raw, window.location.origin)
    if (url.origin !== window.location.origin) return fallback
    if (
      url.pathname.startsWith('/login') ||
      url.pathname.startsWith('/register')
    )
      return fallback
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return fallback
  }
}

/** useSearchParams() must sit under a <Suspense> boundary. */
export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingState message="Carregando..." />}>
      <LoginContent />
    </Suspense>
  )
}

function LoginContent() {
  const router = useRouter()
  const params = useSearchParams()
  const justRegistered = params.get('registered') === 'true'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string
    password?: string
  }>({})
  const [loading, setLoading] = useState(false)
  const [showRegistered, setShowRegistered] = useState(justRegistered)

  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    emailRef.current?.focus()
  }, [])

  const validate = () => {
    const next: typeof fieldErrors = {}
    if (!email.trim()) next.email = 'Informe seu e-mail'
    else if (!EMAIL_PATTERN.test(email.trim())) next.email = 'E-mail inválido'
    if (!password) next.password = 'Informe sua senha'
    setFieldErrors(next)
    if (next.email) emailRef.current?.focus()
    else if (next.password) passwordRef.current?.focus()
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError('')
    if (!validate()) return

    try {
      setLoading(true)
      setShowRegistered(false)

      const result = await signIn('credentials', {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      })

      if (result?.error) {
        // Only the rate-limit message is shown as is; any other failure
        // gets the same generic text.
        setError(
          result.error === TOO_MANY_ATTEMPTS
            ? TOO_MANY_ATTEMPTS
            : INVALID_CREDENTIALS
        )
        setPassword('')
        passwordRef.current?.focus()
      } else {
        router.push(safeCallback(params.get('callbackUrl')))
      }
    } catch (err) {
      console.error('Submit login error. Error:', err)
      setError('Ocorreu um erro. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      eyebrow="Entrar"
      title="Bem-vindo de volta!"
      subtitle="Entre para conferir o ranking e ajustar seus palpites."
      footer={
        <>
          Não tem uma conta?{' '}
          <Link
            href="/register"
            className="text-primary-200 hover:text-primary-100 font-semibold transition-colors"
          >
            Crie uma agora
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {showRegistered && !error && (
          <AuthAlert
            tone="success"
            title="Conta criada!"
            message="Agora é só entrar com seu e-mail e senha."
            onDismiss={() => setShowRegistered(false)}
          />
        )}

        {error && <AuthAlert message={error} onDismiss={() => setError('')} />}

        <AuthField
          ref={emailRef}
          id="email"
          name="email"
          type="email"
          label="E-mail"
          icon={Mail}
          placeholder="seu@email.com"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            if (fieldErrors.email)
              setFieldErrors((f) => ({ ...f, email: undefined }))
          }}
          error={fieldErrors.email}
          disabled={loading}
        />

        <AuthField
          ref={passwordRef}
          id="password"
          name="password"
          type="password"
          label="Senha"
          icon={Lock}
          placeholder="••••••••"
          autoComplete="current-password"
          revealable
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            if (fieldErrors.password)
              setFieldErrors((f) => ({ ...f, password: undefined }))
          }}
          error={fieldErrors.password}
          disabled={loading}
          labelAction={
            <Link
              href="/forgot-password"
              className="text-primary-200 hover:text-primary-100 text-xs font-semibold transition-colors"
            >
              Esqueceu a senha?
            </Link>
          }
        />

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full rounded-xl py-3 text-base"
        >
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Entrando...
            </>
          ) : (
            <>
              Entrar
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </AuthShell>
  )
}
