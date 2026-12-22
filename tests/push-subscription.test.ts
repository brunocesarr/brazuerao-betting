import {
  isAllowedPushEndpoint,
  pushSubscriptionSchema,
} from '@/lib/push-subscription'
import { describe, expect, it } from 'vitest'

const keys = {
  p256dh:
    'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
}

describe('isAllowedPushEndpoint', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc:123',
    'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
    'https://web.push.apple.com/QGuQyavXutnMH',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ])('accepts %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true)
  })

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc', // not https
    'https://fcm.googleapis.com:8443/fcm/send/abc', // custom port
    'https://user@fcm.googleapis.com/x', // credentials
    'https://evilfcm.googleapis.com.attacker.com/x', // suffix trick
    'https://notfcm.googleapis.co/x',
    'https://169.254.169.254/latest/meta-data', // cloud metadata (SSRF)
    'https://localhost/api',
    'not a url',
  ])('refuses %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false)
  })
})

describe('pushSubscriptionSchema', () => {
  it('accepts a browser subscription', () => {
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        expirationTime: null,
        keys,
      }).success
    ).toBe(true)
  })

  it('refuses malformed keys', () => {
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: 'short', auth: keys.auth },
      }).success
    ).toBe(false)
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: keys.p256dh, auth: '<script>alert(1)</script>' },
      }).success
    ).toBe(false)
  })
})
