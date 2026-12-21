'use client'

import { useToast } from '@/lib/contexts/ToastContext'
import {
  buildInviteUrl,
  buildWhatsAppUrl,
  inviteMessage,
} from '@/lib/group-invite'
import { Link2, Loader2, MessageCircle, Share2 } from 'lucide-react'
import { useRef, useState, useSyncExternalStore } from 'react'

interface InviteButtonsProps {
  groupId: string
  groupName: string
}

type InviteAction = 'share' | 'whatsapp' | 'copy'

const BASE =
  'inline-flex min-h-11 min-w-0 flex-1 basis-[7.5rem] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-60'

const noopSubscribe = () => () => {}

/**
 * Web Share support never changes during a visit. The server snapshot is
 * false, so the first render matches the server HTML (no hydration
 * mismatch) and the share button appears right after hydration.
 */
const useCanShare = () =>
  useSyncExternalStore(
    noopSubscribe,
    () =>
      typeof navigator !== 'undefined' && typeof navigator.share === 'function',
    () => false
  )

const domErrorName = (error: unknown) =>
  error instanceof DOMException ? error.name : null

/**
 * Invite link actions for group managers.
 * - Web Share available (phones, Safari, Chrome/Edge on Windows): native
 *   share sheet (WhatsApp, Telegram, Instagram, SMS…) + copy link.
 * - Otherwise: WhatsApp + copy link, as before.
 */
export default function InviteButtons({
  groupId,
  groupName,
}: InviteButtonsProps) {
  const { showToast } = useToast()
  const canShare = useCanShare()
  const [busy, setBusy] = useState<InviteAction | null>(null)
  /**
   * Invite link of this group, reused between taps: no extra request, and
   * the next tap can share/copy synchronously. iOS only allows share sheet,
   * clipboard and new windows right after a tap, which an awaited request
   * can outlast.
   */
  const urlRef = useRef<string | null>(null)

  const fetchUrl = async (): Promise<string | null> => {
    if (urlRef.current) return urlRef.current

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
      const url = buildInviteUrl(window.location.origin, data.code)
      urlRef.current = url
      return url
    } catch {
      showToast({ message: 'Sem conexão. Tente novamente.', type: 'error' })
      return null
    }
  }

  const run = async (action: InviteAction, task: () => Promise<void>) => {
    if (busy) return
    setBusy(action)
    try {
      await task()
    } finally {
      setBusy(null)
    }
  }

  const copyToClipboard = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      showToast({ message: 'Link de convite copiado!', type: 'success' })
    } catch {
      // Clipboard blocked (insecure context / permissions / iOS after an
      // await): show the link; the next tap copies it instantly.
      showToast({
        message: `Toque em "Copiar link" de novo ou copie: ${url}`,
        type: 'info',
      })
    }
  }

  const shareNative = () =>
    run('share', async () => {
      const url = await fetchUrl()
      if (!url) return

      try {
        await navigator.share({
          title: `Convite para o bolão ${groupName}`,
          text: `Entra no meu bolão "${groupName}" no Brazuerão! Monte sua tabela do Brasileirão:`,
          url,
        })
      } catch (error) {
        const name = domErrorName(error)
        // The user closed the share sheet: nothing to report.
        if (name === 'AbortError') return
        // iOS: the tap "expired" while the link was being created. The link
        // is cached now, so the next tap opens the sheet right away.
        if (name === 'NotAllowedError') {
          showToast({
            message: 'Convite pronto! Toque em Compartilhar de novo.',
            type: 'info',
          })
          return
        }
        // Share sheet failed for another reason: copying still works.
        await copyToClipboard(url)
      }
    })

  const shareWhatsApp = () =>
    run('whatsapp', async () => {
      const url = await fetchUrl()
      if (!url) return
      window.open(
        buildWhatsAppUrl(inviteMessage(groupName, url)),
        '_blank',
        'noopener,noreferrer'
      )
    })

  const copyLink = () =>
    run('copy', async () => {
      const url = await fetchUrl()
      if (!url) return
      await copyToClipboard(url)
    })

  const icon = (action: InviteAction, Icon: typeof Link2) =>
    busy === action ? (
      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
    ) : (
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
    )

  return (
    <>
      {canShare ? (
        <button
          type="button"
          onClick={shareNative}
          disabled={busy !== null}
          aria-busy={busy === 'share'}
          className={`${BASE} bg-primary-500 hover:bg-primary-400 text-white shadow-md shadow-black/20`}
        >
          {icon('share', Share2)}
          Compartilhar
        </button>
      ) : (
        <button
          type="button"
          onClick={shareWhatsApp}
          disabled={busy !== null}
          aria-busy={busy === 'whatsapp'}
          className={`${BASE} border border-green-400/30 bg-green-500/10 text-green-100 hover:bg-green-500/20`}
        >
          {icon('whatsapp', MessageCircle)}
          WhatsApp
        </button>
      )}
      <button
        type="button"
        onClick={copyLink}
        disabled={busy !== null}
        aria-busy={busy === 'copy'}
        className={`${BASE} border border-white/10 bg-white/5 text-gray-200 hover:bg-white/10`}
      >
        {icon('copy', Link2)}
        Copiar link
      </button>
    </>
  )
}
