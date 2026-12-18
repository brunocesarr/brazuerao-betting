import { specialSettingsInputSchema } from '@/lib/rule-schemas'
import { type SpecialRuleSettings } from '@/repositories/group-season.repository'
import { type z } from 'zod'

const KEYS = [
  'bonusRuleEnabled',
  'kamikazeRuleEnabled',
  'bonusPoints',
  'kamikazeMultiplier',
  'kamikazePenalty',
] as const

export type ParsedSpecialSettings =
  | { ok: true; settings: Partial<SpecialRuleSettings> | undefined }
  | { ok: false; issues: z.core.$ZodIssue[] }

/**
 * Reads the extra-rule fields of a group request body. `settings` holds only
 * the fields that were sent (undefined when none was), so an edit that omits
 * them leaves the season's settings alone. Out-of-range values are rejected.
 */
export function parseSpecialSettings(body: unknown): ParsedSpecialSettings {
  const source = (body ?? {}) as Record<string, unknown>
  const picked = Object.fromEntries(
    KEYS.filter((key) => source[key] !== undefined).map((key) => [
      key,
      source[key],
    ])
  )
  if (Object.keys(picked).length === 0) return { ok: true, settings: undefined }

  const parsed = specialSettingsInputSchema.safeParse(picked)
  if (!parsed.success) return { ok: false, issues: parsed.error.issues }

  const input = parsed.data
  const settings: Partial<SpecialRuleSettings> = {}
  if (input.bonusRuleEnabled !== undefined)
    settings.bonus = input.bonusRuleEnabled
  if (input.kamikazeRuleEnabled !== undefined) {
    settings.kamikaze = input.kamikazeRuleEnabled
  }
  if (input.bonusPoints !== undefined) settings.bonusPoints = input.bonusPoints
  if (input.kamikazeMultiplier !== undefined) {
    settings.kamikazeMultiplier = input.kamikazeMultiplier
  }
  if (input.kamikazePenalty !== undefined) {
    settings.kamikazePenalty = input.kamikazePenalty
  }
  return { ok: true, settings }
}
