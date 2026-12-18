'use client'

import { useToast } from '@/lib/contexts/ToastContext'
import { Loader2, Share2 } from 'lucide-react'
import { useState } from 'react'

interface RecapShareButtonProps {
  groupId: string
  groupName: string
  season: number
  userId?: string
}

/** Builds the season recap image and opens the share sheet (or downloads it). */
export default function RecapShareButton({
  groupId,
  groupName,
  season,
  userId,
}: RecapShareButtonProps) {
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)

  const share = async () => {
    setBusy(true)
    try {
      const query = new URLSearchParams({ season: String(season) })
      if (userId) query.set('userId', userId)
      const response = await fetch(
        `/api/groups/${encodeURIComponent(groupId)}/recap?${query}`
      )
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        showToast({
          message: data.error ?? 'Não foi possível gerar o resumo',
          type: 'error',
        })
        return
      }

      const blob = await response.blob()
      const file = new File([blob], `brazuerao-${season}.png`, {
        type: 'image/png',
      })

      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Brazuerão ${season}`,
          text: `Meu resultado no grupo "${groupName}" em ${season}!`,
        })
        return
      }

      // No file sharing (desktop browsers): download the image instead.
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      // The user closing the share sheet is not an error.
      if (error instanceof DOMException && error.name === 'AbortError') return
      showToast({ message: 'Sem conexão. Tente novamente.', type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      disabled={busy}
      className="btn-primary min-h-11 rounded-xl px-4 py-2 text-sm"
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Share2 className="h-4 w-4" />
      )}
      Compartilhar resumo
    </button>
  )
}
