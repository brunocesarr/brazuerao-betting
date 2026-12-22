import { z } from 'zod'

export const GROUP_NAME_MIN = 3
export const GROUP_NAME_MAX = 100
export const GROUP_CHALLENGE_MAX = 500
const MAX_RULES = 50

/**
 * A deadline sent as an ISO string (JSON) or a timestamp. Only those are
 * coerced: `null` or `true` would otherwise become a valid 1970 date.
 */
const deadlineSchema = z
  .union([z.string().min(1), z.number()], { error: 'Prazo inválido' })
  .pipe(z.coerce.date({ error: 'Prazo inválido' }))

const groupFieldsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(
      GROUP_NAME_MIN,
      `O nome deve ter no mínimo ${GROUP_NAME_MIN} caracteres`
    )
    .max(
      GROUP_NAME_MAX,
      `O nome deve ter no máximo ${GROUP_NAME_MAX} caracteres`
    ),
  challenge: z
    .string()
    .trim()
    .max(
      GROUP_CHALLENGE_MAX,
      `O desafio deve ter no máximo ${GROUP_CHALLENGE_MAX} caracteres`
    )
    .nullish()
    // Empty clears the challenge (null), it never means "leave it".
    .transform((value) => value || null),
  isPrivate: z.boolean(),
  allowPublicViewing: z.boolean(),
  deadlineAt: deadlineSchema,
})

/**
 * Body of POST /api/user/groups. Extra-rule fields are validated separately
 * by parseSpecialSettings.
 */
export const createGroupBodySchema = groupFieldsSchema.extend({
  deadlineAt: deadlineSchema.refine(
    (date) => date.getTime() > Date.now(),
    'O prazo deve ser no futuro'
  ),
  rules: z.array(z.string().min(1)).max(MAX_RULES).default([]),
})

/** Body of PATCH /api/user/groups/[groupId]. */
export const updateGroupBodySchema = groupFieldsSchema

export type CreateGroupBody = z.infer<typeof createGroupBodySchema>
export type UpdateGroupBody = z.infer<typeof updateGroupBodySchema>
