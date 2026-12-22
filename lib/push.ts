import { prisma } from '@/lib/prisma'
import {
  sendNotification,
  setVapidDetails,
  WebPushError,
  type PushSubscription as WebPushSubscription,
} from 'web-push'

/**
 * Web Push sending (server only).
 *
 * Needs three variables (generate the keys with
 * `npx web-push generate-vapid-keys`):
 * - VAPID_PUBLIC_KEY: also given to the browser to subscribe (GET
 *   /api/user/push), read at runtime so changing it needs no rebuild.
 * - VAPID_PRIVATE_KEY: secret.
 * - VAPID_SUBJECT: "mailto:..." or an https URL, sent to the push services.
 * Without them push is off: nothing is sent and the UI hides the option.
 */

/** What the service worker shows (public/sw.js, "push" event). */
export interface PushPayload {
  title: string
  body: string
  /** Opened when the notification is clicked (same-origin path). */
  url?: string
  /** Same tag replaces the previous notification instead of stacking. */
  tag?: string
}

export interface PushSendReport {
  sent: number
  /** Devices that no longer exist (404/410), deleted. */
  removed: number
  failed: number
}

/** A message stays this long at the push service for an offline device. */
const TTL_SECONDS = 12 * 60 * 60
const SEND_TIMEOUT_MS = 10_000
/** Parallel sends; push services rate-limit bursts per origin. */
const CONCURRENCY = 10

let vapidReady: boolean | null = null

export function isPushConfigured(): boolean {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY &&
    process.env.VAPID_PRIVATE_KEY &&
    process.env.VAPID_SUBJECT
  )
}

function ensureVapid(): boolean {
  if (vapidReady !== null) return vapidReady
  if (!isPushConfigured()) {
    vapidReady = false
    return false
  }
  try {
    setVapidDetails(
      process.env.VAPID_SUBJECT!,
      process.env.VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!
    )
    vapidReady = true
  } catch (error) {
    console.error('[push] invalid VAPID configuration:', error)
    vapidReady = false
  }
  return vapidReady
}

export const getVapidPublicKey = (): string | null =>
  isPushConfigured() ? process.env.VAPID_PUBLIC_KEY! : null

/** Test hook: forget the cached VAPID setup. */
export function resetPushConfigForTests() {
  vapidReady = null
}

/** The device is gone for good: the push service will never accept it. */
const isGone = (error: unknown) =>
  error instanceof WebPushError &&
  (error.statusCode === 404 || error.statusCode === 410)

async function runPool<T>(
  items: T[],
  worker: (item: T) => Promise<void>,
  shouldStop: () => boolean
) {
  let next = 0
  const lanes = Array.from(
    { length: Math.min(CONCURRENCY, items.length) },
    async () => {
      while (next < items.length && !shouldStop()) {
        const item = items[next++]
        await worker(item)
      }
    }
  )
  await Promise.all(lanes)
}

/**
 * Sends each message to every device of its user. Devices the push service
 * reports as gone are deleted. Never throws: failures are counted and
 * logged, so one bad device never stops the others.
 * `shouldStop` lets a time-boxed job (the cron) stop starting new sends.
 */
export async function sendPushToUsers(
  messages: { userId: string; payload: PushPayload }[],
  { shouldStop = () => false }: { shouldStop?: () => boolean } = {}
): Promise<PushSendReport> {
  const report: PushSendReport = { sent: 0, removed: 0, failed: 0 }
  if (messages.length === 0 || !ensureVapid()) return report

  const userIds = [...new Set(messages.map((message) => message.userId))]
  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId: { in: userIds } },
    select: {
      id: true,
      userId: true,
      endpoint: true,
      p256dh: true,
      auth: true,
    },
  })
  if (subscriptions.length === 0) return report

  const byUser = new Map<string, typeof subscriptions>()
  for (const subscription of subscriptions) {
    const list = byUser.get(subscription.userId) ?? []
    list.push(subscription)
    byUser.set(subscription.userId, list)
  }

  const deliveries = messages.flatMap(({ userId, payload }) =>
    (byUser.get(userId) ?? []).map((subscription) => ({
      subscription,
      body: JSON.stringify(payload),
    }))
  )
  const gone: string[] = []

  await runPool(
    deliveries,
    async ({ subscription, body }) => {
      const target: WebPushSubscription = {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }
      try {
        await sendNotification(target, body, {
          TTL: TTL_SECONDS,
          timeout: SEND_TIMEOUT_MS,
        })
        report.sent++
      } catch (error) {
        if (isGone(error)) {
          gone.push(subscription.id)
          return
        }
        report.failed++
        console.error(
          '[push] send failed:',
          error instanceof WebPushError
            ? `${error.statusCode} ${error.body}`
            : error
        )
      }
    },
    shouldStop
  )

  if (gone.length > 0) {
    const { count } = await prisma.pushSubscription.deleteMany({
      where: { id: { in: gone } },
    })
    report.removed = count
  }
  return report
}
