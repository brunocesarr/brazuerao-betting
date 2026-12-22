import { z } from 'zod'

const ALIASES_MAX = 20

export const teamInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'O nome precisa ter ao menos 2 caracteres')
    .max(60, 'O nome pode ter no máximo 60 caracteres'),
  slug: z
    .string()
    .trim()
    .max(60)
    .regex(/^[a-z0-9-]*$/, 'Use só letras minúsculas, números e hífen')
    .optional(),
  sofascoreId: z.number().int().positive().nullable().optional(),
  aliases: z
    .array(z.string().trim().min(2).max(60))
    .max(ALIASES_MAX, `No máximo ${ALIASES_MAX} apelidos`)
    .default([]),
})

export type TeamInputBody = z.infer<typeof teamInputSchema>
