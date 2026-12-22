import { authOptions } from '@/lib/auth'
import { sendPushToUsers } from '@/lib/push'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/** Sends a test notification to every device of the signed-in user. */
export async function POST() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const rate = await consumeRateLimit(
      'push:test',
      session.user.id,
      RATE_LIMITS.pushTestPerUser
    )
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Você já enviou vários testes. Tente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      )
    }

    const report = await sendPushToUsers([
      {
        userId: session.user.id,
        payload: {
          title: '🔔 Notificações ativadas',
          body: 'Você vai receber avisos de prazo, ranking e Kamikaze.',
          url: '/user/profile',
          tag: 'test',
        },
      },
    ])
    if (report.sent === 0) {
      return NextResponse.json(
        { error: 'Nenhum dispositivo recebeu o teste. Ative de novo.' },
        { status: 404 }
      )
    }
    return NextResponse.json({ success: true, ...report })
  } catch (error) {
    console.error('Erro ao enviar notificação de teste:', error)
    return NextResponse.json(
      { error: 'Falha ao enviar notificação de teste' },
      { status: 500 }
    )
  }
}
