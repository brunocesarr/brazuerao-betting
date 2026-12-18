import { randomBytes } from 'crypto'

/** 12 random bytes -> 16 url-safe chars (96 bits: not guessable). */
export function generateInviteCode(): string {
  return randomBytes(12).toString('base64url')
}

export const INVITE_CODE_PATTERN = /^[A-Za-z0-9_-]{16}$/

export function isValidInviteCode(code: string): boolean {
  return INVITE_CODE_PATTERN.test(code)
}

export function buildInviteUrl(origin: string, code: string): string {
  return `${origin.replace(/\/$/, '')}/join/${code}`
}

export function inviteMessage(groupName: string, url: string): string {
  return `Bora palpitar a classificação do Brasileirão no grupo "${groupName}"? Entre pelo link: ${url}`
}

export function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}
