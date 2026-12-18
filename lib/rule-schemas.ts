import { z } from 'zod'

export const RULE_TYPES = [
  'EXACT_CHAMPION',
  'EXACT_POSITION',
  'ZONE_MATCH',
] as const

export type RuleType = (typeof RULE_TYPES)[number]

const MAX_POSITION = 40

const rangeSchema = z.object({
  rangeStart: z
    .number({ message: 'Informe o início da faixa' })
    .int()
    .min(1, 'A faixa começa no 1º')
    .max(MAX_POSITION),
  rangeEnd: z
    .number({ message: 'Informe o fim da faixa' })
    .int()
    .min(1)
    .max(MAX_POSITION, `A faixa vai até o ${MAX_POSITION}º`),
})

const ruleBase = z.object({
  ruleType: z.enum(RULE_TYPES, { message: 'Tipo de regra inválido' }),
  description: z
    .string()
    .trim()
    .min(3, 'A descrição deve ter pelo menos 3 caracteres')
    .max(120, 'A descrição deve ter no máximo 120 caracteres'),
  points: z
    .number({ message: 'Informe os pontos' })
    .int('Use um número inteiro')
    .min(0, 'Os pontos não podem ser negativos')
    .max(100, 'Máximo de 100 pontos'),
  priority: z
    .number({ message: 'Informe a ordem' })
    .int('Use um número inteiro')
    .min(0)
    .max(1000),
  ranges: z.array(rangeSchema).max(10, 'Máximo de 10 faixas').nullish(),
  isDefault: z.boolean().default(false),
})

type RuleBaseInput = z.infer<typeof ruleBase>

const checkRanges = (rule: RuleBaseInput, ctx: z.RefinementCtx) => {
  const ranges = rule.ranges ?? []

  if (rule.ruleType === 'ZONE_MATCH' && ranges.length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['ranges'],
      message: 'Regras de zona precisam de pelo menos uma faixa',
    })
  }

  ranges.forEach((range, index) => {
    if (range.rangeStart > range.rangeEnd) {
      ctx.addIssue({
        code: 'custom',
        path: ['ranges', index],
        message: 'O início da faixa deve ser menor ou igual ao fim',
      })
    }
  })

  const sorted = [...ranges].sort((a, b) => a.rangeStart - b.rangeStart)
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].rangeStart <= sorted[i - 1].rangeEnd) {
      ctx.addIssue({
        code: 'custom',
        path: ['ranges'],
        message: 'As faixas não podem se sobrepor',
      })
      break
    }
  }
}

export const ruleInputSchema = ruleBase.superRefine(checkRanges)

export const createRuleSchema = ruleBase
  .extend({ linkToAllGroups: z.boolean().optional() })
  .superRefine(checkRanges)

export const groupRulesSchema = z.object({
  ruleIds: z.array(z.string().min(1)).max(50),
})

export type RuleInput = z.infer<typeof ruleInputSchema>

/** Champion rules never use ranges; ranges are stored sorted. */
export function normalizeRuleInput(rule: RuleInput): RuleInput {
  const ranges =
    rule.ruleType === 'EXACT_CHAMPION' || !rule.ranges?.length
      ? null
      : [...rule.ranges].sort((a, b) => a.rangeStart - b.rangeStart)
  return { ...rule, description: rule.description.trim(), ranges }
}

// ============================================================================
// EXTRA RULES (bonus favorite team, kamikaze) settings of a group and season
// ============================================================================

export const KAMIKAZE_MULTIPLIER_MIN = 2
export const KAMIKAZE_MULTIPLIER_MAX = 10
export const SPECIAL_POINTS_MAX = 100

/**
 * Any subset of the settings; omitted keys mean "leave as they are".
 * `bonusPoints` / `kamikazePenalty` null = automatic (highest rule + 1).
 */
export const specialSettingsInputSchema = z.object({
  bonusRuleEnabled: z.boolean().optional(),
  kamikazeRuleEnabled: z.boolean().optional(),
  bonusPoints: z
    .number()
    .int()
    .min(0)
    .max(SPECIAL_POINTS_MAX)
    .nullable()
    .optional(),
  kamikazeMultiplier: z
    .number()
    .int()
    .min(KAMIKAZE_MULTIPLIER_MIN)
    .max(KAMIKAZE_MULTIPLIER_MAX)
    .optional(),
  kamikazePenalty: z
    .number()
    .int()
    .min(0)
    .max(SPECIAL_POINTS_MAX)
    .nullable()
    .optional(),
})

export type SpecialSettingsInput = z.infer<typeof specialSettingsInputSchema>
