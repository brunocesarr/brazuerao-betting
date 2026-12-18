'use client'

import { useToast } from '@/lib/contexts/ToastContext'
import { Loader2, Users } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

interface JoinInviteProps {
  code: string
  invite: {
    groupId: string
    name: string
    challenge: string | null
    members: number
  } | null
}

export default function JoinInvite({ code, invite }: JoinInviteProps) {
  const { status } = useSession()
  const { showToast } = useToast()
  const router = useRouter()
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!invite) {
    return (
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#141414] p-6 text-center">
        <h1 className="text-xl font-bold text-white">Convite inválido</h1>
        <p className="mt-2 text-sm text-gray-400">
          Este link não existe mais ou foi substituído. Peça um novo link a um
          administrador do grupo.
        </p>
        <Link href="/" className="btn-primary mt-5 min-h-11 rounded-xl px-5">
          Ir para o início
        </Link>
      </div>
    )
  }

  const loginHref = `/login?callbackUrl=${encodeURIComponent(`/join/${code}`)}`

  const join = async () => {
    setJoining(true)
    setError(null)
    try {
      const response = await fetch(`/api/invites/${code}`, { method: 'POST' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(data.error ?? 'Não foi possível entrar no grupo.')
        return
      }
      showToast({ message: `Você entrou em ${invite.name}!`, type: 'success' })
      // Hard navigation so the session context reloads the group list.
      router.push(`/betting?groupId=${encodeURIComponent(data.groupId)}`)
      router.refresh()
    } catch {
      setError('Sem conexão. Tente novamente.')
    } finally {
      setJoining(false)
    }
  }

  return (
    <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#141414] p-6 text-center shadow-xl">
      <p className="text-primary-300 text-xs font-semibold tracking-[0.2em] uppercase">
        Convite
      </p>
      <h1 className="mt-2 text-2xl font-black break-words text-white">
        {invite.name}
      </h1>
      {invite.challenge && (
        <p className="mt-2 text-sm text-gray-300">{invite.challenge}</p>
      )}
      <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-gray-400">
        <Users className="h-4 w-4" />
        {invite.members}{' '}
        {invite.members === 1 ? 'participante' : 'participantes'}
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-2">
        {status === 'authenticated' ? (
          <button
            type="button"
            onClick={join}
            disabled={joining}
            className="btn-primary min-h-12 rounded-xl"
          >
            {joining ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              'Entrar no grupo'
            )}
          </button>
        ) : status === 'loading' ? (
          <div className="min-h-12" />
        ) : (
          <>
            <Link href={loginHref} className="btn-primary min-h-12 rounded-xl">
              Entrar para participar
            </Link>
            <Link
              href={`/register?callbackUrl=${encodeURIComponent(`/join/${code}`)}`}
              className="min-h-12 rounded-xl border border-white/10 py-3 text-sm font-semibold text-gray-200 hover:bg-white/5"
            >
              Criar conta
            </Link>
          </>
        )}
      </div>
    </div>
  )
}
