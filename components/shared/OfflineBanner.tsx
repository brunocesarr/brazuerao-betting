'use client'

import { useOnlineStatus } from '@/lib/hooks/useOnlineStatus'
import { WifiOff } from 'lucide-react'

/** Shown while the device has no connection. Saving and loading will fail. */
export default function OfflineBanner({ className }: { className?: string }) {
  const online = useOnlineStatus()
  if (online) return null

  return (
    <div
      role="alert"
      className={`flex items-center gap-3 rounded-2xl border border-yellow-300/30 bg-yellow-300/[0.07] p-3 text-sm text-yellow-100 ${className ?? ''}`}
    >
      <WifiOff className="h-5 w-5 shrink-0 text-yellow-300" />
      <p>
        <strong>Sem conexão.</strong> Você pode continuar ajustando a tabela,
        mas só conseguirá salvar quando a internet voltar.
      </p>
    </div>
  )
}
