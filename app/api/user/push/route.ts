import { authOptions } from '@/lib/auth'
import { getVapidPublicKey } from '@/lib/push'
import {
  deletePushSubscription,
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
  savePushSubscription,
} from '@/lib/push-subscription'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { getServerSession } from 'next-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const unauthorized = () =>
  NextResponse.json({ error: 'Não autorizado' }, { status: 401 })

async function limited(userId: string) {
  const result = await consumeRateLimit(
    'push:subscribe',
    userId,
    RATE_LIMITS.pushSubscribePerUser
  )
  return result.allowed
    ? null
    : NextResponse.json(
        { error: 'Muitas tentativas. Tente novamente mais tarde.' },
        {
          status: 429,
          headers: { 'Retry-After': String(result.retryAfterSeconds) },
        }
      )
}

/** Whether push is set up on the server, and the key browsers need. */
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return unauthorized()

  const publicKey = getVapidPublicKey()
  return NextResponse.json({ enabled: publicKey !== null, publicKey })
}

/** Saves this device (body: PushSubscription.toJSON()). */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return unauthorized()
    if (!getVapidPublicKey()) {
      return NextResponse.json(
        { error: 'Notificações não estão disponíveis no momento' },
        { status: 503 }
      )
    }
    const tooMany = await limited(session.user.id)
    if (tooMany) return tooMany

    const body = pushSubscriptionSchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) {
      return NextResponse.json(
        { error: 'Inscrição inválida', details: body.error.issues },
        { status: 400 }
      )
    }

    await savePushSubscription(
      session.user.id,
      body.data,
      request.headers.get('user-agent')
    )
    return NextResponse.json({ success: true }, { status: 201 })
  } catch (error) {
    console.error('Erro ao ativar notificações:', error)
    return NextResponse.json(
      { error: 'Falha ao ativar notificações' },
      { status: 500 }
    )
  }
}

/** Removes this device (body: { endpoint }). */
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return unauthorized()
    const tooMany = await limited(session.user.id)
    if (tooMany) return tooMany

    const body = pushUnsubscribeSchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success) {
      return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 })
    }

    await deletePushSubscription(session.user.id, body.data.endpoint)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erro ao desativar notificações:', error)
    return NextResponse.json(
      { error: 'Falha ao desativar notificações' },
      { status: 500 }
    )
  }
}
