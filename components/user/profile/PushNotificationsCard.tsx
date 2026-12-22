'use client'

import { useToast } from '@/lib/contexts/ToastContext'
import {
  disablePush,
  enablePush,
  getPushState,
  sendTestPush,
  type PushState,
} from '@/lib/push-client'
import axios from 'axios'
import { Bell, BellOff, BellRing, Loader2, Send } from 'lucide-react'
import { useEffect, useState } from 'react'

const TOPICS = [
  'O prazo do bolão fecha em menos de 24h',
  'Você subiu no ranking de um grupo',
  'Seu Kamikaze saiu da posição escolhida',
]

const HINTS: Partial<Record<PushState, string>> = {
  unsupported: 'Este navegador não suporta notificações.',
  'needs-install':
    'No iPhone e no iPad, adicione o Brazuerão à Tela de Início (Compartilhar → Adicionar à Tela de Início) e ative por lá.',
  unavailable: 'As notificações ainda não estão disponíveis no site.',
  denied:
    'As notificações estão bloqueadas para este site. Libere nas configurações do navegador e tente de novo.',
}

const messageOf = (error: unknown, fallback: string) =>
  (axios.isAxiosError(error) &&
    typeof error.response?.data?.error === 'string' &&
    error.response.data.error) ||
  fallback

/** Profile card: turn push notifications on/off for this device. */
export default function PushNotificationsCard() {
  const { showToast } = useToast()
  const [state, setState] = useState<PushState>('loading')
  const [busy, setBusy] = useState<'toggle' | 'test' | null>(null)

  useEffect(() => {
    let cancelled = false
    getPushState()
      .then((next) => !cancelled && setState(next))
      .catch(() => !cancelled && setState('unavailable'))
    return () => {
      cancelled = true
    }
  }, [])

  const toggle = async () => {
    setBusy('toggle')
    try {
      const next = state === 'on' ? await disablePush() : await enablePush()
      setState(next)
      if (next === 'on') {
        showToast({
          type: 'success',
          message: 'Notificações ativadas neste dispositivo.',
        })
      } else if (next === 'denied') {
        showToast({ type: 'warning', message: HINTS.denied! })
      }
    } catch (error) {
      showToast({
        type: 'error',
        message: messageOf(error, 'Não foi possível ativar as notificações.'),
      })
    } finally {
      setBusy(null)
    }
  }

  const test = async () => {
    setBusy('test')
    try {
      await sendTestPush()
      showToast({ type: 'success', message: 'Notificação de teste enviada.' })
    } catch (error) {
      showToast({
        type: 'error',
        message: messageOf(error, 'Falha ao enviar o teste.'),
      })
    } finally {
      setBusy(null)
    }
  }

  const isOn = state === 'on'
  const canToggle = state === 'on' || state === 'off'
  const hint = HINTS[state]

  return (
    <section
      aria-labelledby="push-card-title"
      className="rounded-3xl border border-white/10 bg-[#141414] p-5 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <span className="bg-primary-500/15 text-primary-300 grid h-9 w-9 shrink-0 place-items-center rounded-xl">
          {isOn ? (
            <BellRing className="h-5 w-5" />
          ) : (
            <Bell className="h-5 w-5" />
          )}
        </span>
        <div className="min-w-0">
          <h2 id="push-card-title" className="text-base font-bold text-white">
            Notificações
          </h2>
          <p className="text-xs text-gray-400">
            {isOn
              ? 'Ativadas neste dispositivo. Você será avisado quando:'
              : 'Receba avisos neste dispositivo quando:'}
          </p>
        </div>
      </div>

      <ul className="mt-3 space-y-1.5 text-sm text-gray-300">
        {TOPICS.map((topic) => (
          <li key={topic} className="flex gap-2">
            <span aria-hidden className="text-primary-400">
              •
            </span>
            {topic}
          </li>
        ))}
      </ul>

      {hint && (
        <p className="mt-4 rounded-xl border border-yellow-300/20 bg-yellow-300/[0.07] px-3 py-2 text-xs text-yellow-100">
          {hint}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {(state === 'loading' || canToggle) && (
          <button
            type="button"
            onClick={toggle}
            disabled={state === 'loading' || busy !== null}
            aria-pressed={isOn}
            className={
              isOn
                ? 'inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-semibold text-gray-200 transition-colors hover:bg-white/10 disabled:opacity-50'
                : 'btn-primary min-h-10 flex-1 rounded-xl px-3 py-2 text-sm disabled:opacity-50'
            }
          >
            {busy === 'toggle' || state === 'loading' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isOn ? (
              <BellOff className="h-4 w-4" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
            {isOn ? 'Desativar' : 'Ativar notificações'}
          </button>
        )}
        {isOn && (
          <button
            type="button"
            onClick={test}
            disabled={busy !== null}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-semibold text-gray-200 transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            {busy === 'test' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Testar
          </button>
        )}
      </div>
    </section>
  )
}
