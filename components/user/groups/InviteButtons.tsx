'use client'

import { useToast } from '@/lib/contexts/ToastContext'
import {
  buildInviteUrl,
  buildWhatsAppUrl,
  inviteMessage,
} from '@/lib/group-invite'
import { Link2, MessageCircle } from 'lucide-react'
import { useState } from 'react'

interface InviteButtonsProps {
  groupId: string
  groupName: string
}

const BASE =
  'inline-flex min-h-11 min-w-0 flex-1 basis-[7.5rem] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-60'

/** Invite link actions for group managers: WhatsApp share and copy link. */
export default function InviteButtons({
  groupId,
  groupName,
}: InviteButtonsProps) {
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)

  const fetchUrl = async (): Promise<string | null> => {
    try {
      const response = await fetch(
        `/api/user/groups/${encodeURIComponent(groupId)}/invite`,
        { method: 'POST' }
      )
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.code) {
        showToast({
          message: data.error ?? 'Não foi possível gerar o convite',
          type: 'error',
        })
        return null
      }
      return buildInviteUrl(window.location.origin, data.code)
    } catch {
      showToast({ message: 'Sem conexão. Tente novamente.', type: 'error' })
      return null
    }
  }

  const shareWhatsApp = async () => {
    setBusy(true)
    const url = await fetchUrl()
    setBusy(false)
    if (!url) return
    window.open(
      buildWhatsAppUrl(inviteMessage(groupName, url)),
      '_blank',
      'noopener,noreferrer'
    )
  }

  const copyLink = async () => {
    setBusy(true)
    const url = await fetchUrl()
    setBusy(false)
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      showToast({ message: 'Link de convite copiado!', type: 'success' })
    } catch {
      // Clipboard blocked (insecure context / permissions): show the link.
      showToast({ message: `Copie o link: ${url}`, type: 'info' })
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={shareWhatsApp}
        disabled={busy}
        className={`${BASE} border border-green-400/30 bg-green-500/10 text-green-100 hover:bg-green-500/20`}
      >
        <MessageCircle className="h-4 w-4 shrink-0" />
        WhatsApp
      </button>
      <button
        type="button"
        onClick={copyLink}
        disabled={busy}
        className={`${BASE} border border-white/10 bg-white/5 text-gray-200 hover:bg-white/10`}
      >
        <Link2 className="h-4 w-4 shrink-0" />
        Copiar link
      </button>
    </>
  )
}
