import { prisma } from '@/lib/prisma'
import { z } from 'zod'

/**
 * Push services of the browsers that support Web Push. The server POSTs to
 * the subscription's endpoint, so any other host is refused: otherwise a
 * crafted subscription could make the server call internal or arbitrary
 * URLs (SSRF).
 */
const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com', // Chrome, Edge (Chromium), Opera, Samsung, Android
  'updates.push.services.mozilla.com', // Firefox
  'push.services.mozilla.com',
  'web.push.apple.com', // Safari, iOS home-screen apps
  'notify.windows.com', // legacy Edge / Windows (wns2-*.notify.windows.com)
]

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username) {
    return false
  }
  const host = url.hostname.toLowerCase()
  return PUSH_SERVICE_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`)
  )
}

const base64Url = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/, 'Chave inválida')

/** The browser's PushSubscription.toJSON(). */
export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .max(2048)
    .refine(isAllowedPushEndpoint, 'Serviço de push não suportado'),
  keys: z.object({
    // P-256 public key: 65 bytes, 87-88 chars in base64url.
    p256dh: base64Url(80, 100),
    // 16-byte auth secret: 22-24 chars.
    auth: base64Url(16, 32),
  }),
})

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().min(1).max(2048),
})

/** Devices kept per user; the oldest beyond this are dropped. */
export const MAX_DEVICES_PER_USER = 10

/**
 * Saves a device for the user. The endpoint is unique per browser: the same
 * browser subscribing with another account moves to that account, so a
 * shared computer never notifies the previous user.
 */
export async function savePushSubscription(
  userId: string,
  subscription: z.infer<typeof pushSubscriptionSchema>,
  userAgent: string | null
) {
  const data = {
    userId,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    userAgent: userAgent?.slice(0, 300) ?? null,
  }
  await prisma.pushSubscription.upsert({
    where: { endpoint: subscription.endpoint },
    create: { endpoint: subscription.endpoint, ...data },
    update: data,
  })

  const devices = await prisma.pushSubscription.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    select: { id: true },
  })
  const extra = devices.slice(MAX_DEVICES_PER_USER).map((device) => device.id)
  if (extra.length > 0) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: extra } } })
  }
}

/** Removes this device; only the user's own subscription can be removed. */
export async function deletePushSubscription(userId: string, endpoint: string) {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } })
}
