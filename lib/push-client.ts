'use client'

import { appBrazuerao } from '@/repositories/apiBrazuerao'

/**
 * Browser side of push notifications: permission, subscription and keeping
 * the server in sync. The service worker (public/sw.js) shows them.
 */

export type PushState =
  | 'loading'
  /** Browser without Web Push, or a dev build (no service worker). */
  | 'unsupported'
  /** iPhone/iPad: only works once the app is added to the home screen. */
  | 'needs-install'
  /** The server has no VAPID keys configured. */
  | 'unavailable'
  /** The user blocked notifications for the site in the browser. */
  | 'denied'
  | 'off'
  | 'on'

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // iPadOS reports itself as a Mac with touch.
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export const isPushSupported = () =>
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i)
  return output
}

/**
 * The app's service worker. Registered by ServiceWorkerRegister in
 * production only (in dev it would serve stale chunks): none in dev.
 */
async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  const existing = await navigator.serviceWorker.getRegistration('/')
  if (existing) return existing
  if (process.env.NODE_ENV !== 'production') return null
  await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  return navigator.serviceWorker.ready
}

async function getServerConfig(): Promise<string | null> {
  const { data } = await appBrazuerao.get<{
    enabled: boolean
    publicKey: string | null
  }>('/user/push')
  return data.enabled ? data.publicKey : null
}

const saveOnServer = (subscription: PushSubscription) =>
  appBrazuerao.post('/user/push', subscription.toJSON())

/**
 * Current state for this browser. When already subscribed, the subscription
 * is saved again for the signed-in user: if someone else used push on this
 * browser before, the device now belongs to whoever is signed in.
 */
export async function getPushState(): Promise<PushState> {
  if (!isPushSupported()) {
    return isIos() && !isStandalone() ? 'needs-install' : 'unsupported'
  }
  const registration = await getRegistration()
  if (!registration) return 'unsupported'
  if ((await getServerConfig()) === null) return 'unavailable'
  if (Notification.permission === 'denied') return 'denied'

  const subscription = await registration.pushManager.getSubscription()
  if (!subscription || Notification.permission !== 'granted') return 'off'
  await saveOnServer(subscription).catch(() => {})
  return 'on'
}

/** Asks permission (must run from a click) and subscribes this device. */
export async function enablePush(): Promise<PushState> {
  const registration = await getRegistration()
  if (!registration) return 'unsupported'
  const publicKey = await getServerConfig()
  if (!publicKey) return 'unavailable'

  const permission = await Notification.requestPermission()
  if (permission === 'denied') return 'denied'
  if (permission !== 'granted') return 'off'

  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }))
  try {
    await saveOnServer(subscription)
  } catch (error) {
    // Keep both sides in agreement: no local subscription the server
    // does not know about.
    await subscription.unsubscribe().catch(() => {})
    throw error
  }
  return 'on'
}

/** Unsubscribes this device, on the server and in the browser. */
export async function disablePush(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported'
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager.getSubscription()
  if (subscription) {
    await appBrazuerao
      .delete('/user/push', { data: { endpoint: subscription.endpoint } })
      .catch(() => {})
    await subscription.unsubscribe().catch(() => {})
  }
  return 'off'
}

/**
 * On sign-out: stop notifications on this device, so the next person on a
 * shared computer or phone does not see the previous user's. Best effort
 * and time-boxed: never blocks the sign-out.
 */
export async function disablePushOnSignOut(): Promise<void> {
  if (!isPushSupported()) return
  await Promise.race([
    disablePush().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ])
}

export async function sendTestPush(): Promise<void> {
  await appBrazuerao.post('/user/push/test')
}
