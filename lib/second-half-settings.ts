import { type SecondHalfSettings } from '@/utils/second-half.utils'
import { z } from 'zod'

const schema = z.object({
  secondHalfEnabled: z.boolean().optional(),
  secondHalfDeadlineAt: z.coerce.date().nullable().optional(),
})

export type ParsedSecondHalfSettings =
  | { ok: true; settings: Partial<SecondHalfSettings> | undefined }
  | { ok: false; issues: z.core.$ZodIssue[] }

/**
 * Reads the second-half mini-bolão fields of a group request body. Only the
 * fields that were sent come back (undefined when none was), so an edit
 * that omits them leaves the season's settings alone.
 */
export function parseSecondHalfSettings(
  body: unknown
): ParsedSecondHalfSettings {
  const source = (body ?? {}) as Record<string, unknown>
  if (
    source.secondHalfEnabled === undefined &&
    source.secondHalfDeadlineAt === undefined
  ) {
    return { ok: true, settings: undefined }
  }

  const parsed = schema.safeParse({
    secondHalfEnabled: source.secondHalfEnabled,
    secondHalfDeadlineAt: source.secondHalfDeadlineAt,
  })
  if (!parsed.success) return { ok: false, issues: parsed.error.issues }
  if (
    parsed.data.secondHalfDeadlineAt &&
    Number.isNaN(parsed.data.secondHalfDeadlineAt.getTime())
  ) {
    return {
      ok: false,
      issues: [
        {
          code: 'custom',
          path: ['secondHalfDeadlineAt'],
          message: 'Data inválida',
          input: source.secondHalfDeadlineAt,
        },
      ],
    }
  }

  const settings: Partial<SecondHalfSettings> = {}
  if (parsed.data.secondHalfEnabled !== undefined) {
    settings.enabled = parsed.data.secondHalfEnabled
  }
  if (parsed.data.secondHalfDeadlineAt !== undefined) {
    settings.deadlineAt = parsed.data.secondHalfDeadlineAt
  }
  return { ok: true, settings }
}
