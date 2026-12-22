// web-push 4 is ESM and ships no types (@types/web-push targets 3.x).
// Only what lib/push.ts uses.
declare module 'web-push' {
  export interface PushSubscriptionKeys {
    p256dh: string
    auth: string
  }

  export interface PushSubscription {
    endpoint: string
    keys: PushSubscriptionKeys
  }

  export interface RequestOptions {
    /** Seconds the push service keeps the message for an offline device. */
    TTL?: number
    urgency?: 'very-low' | 'low' | 'normal' | 'high'
    topic?: string
    /** Milliseconds. */
    timeout?: number
  }

  export interface SendResult {
    statusCode: number
    body: string
    headers: Record<string, string>
  }

  export class WebPushError extends Error {
    statusCode: number
    headers: Record<string, string>
    body: string
    endpoint: string
  }

  export function setVapidDetails(
    subject: string,
    publicKey: string,
    privateKey: string
  ): void

  export function sendNotification(
    subscription: PushSubscription,
    payload?: string | Buffer | null,
    options?: RequestOptions
  ): Promise<SendResult>

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string }
}
