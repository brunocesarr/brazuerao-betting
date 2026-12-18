import { RuleTypeEnum } from '@/constants/constants'
import { type TeamPositionAPIResponse } from '@/types/api'
import { type BetRuleDBModel } from '@/types/entities'

export const TEAM_NAMES = [
  'Flamengo',
  'Palmeiras',
  'Cruzeiro',
  'Mirassol',
  'Fluminense',
  'Botafogo',
  'Bahia',
  'São Paulo',
  'Grêmio',
  'Red Bull Bragantino',
  'Atlético-MG',
  'Santos',
  'Corinthians',
  'Vasco',
  'Vitória',
  'Internacional',
  'Ceará',
  'Fortaleza',
  'Juventude',
  'Sport',
]

export const buildTable = (
  names: string[] = TEAM_NAMES,
  played = 2 * (names.length - 1)
): TeamPositionAPIResponse[] =>
  names.map((name, index) => ({ position: index + 1, played, name }))

export const rule = (
  fields: Pick<BetRuleDBModel, 'id' | 'ruleType' | 'points' | 'priority'> &
    Partial<BetRuleDBModel>
): BetRuleDBModel => ({
  description: fields.id,
  isActive: true,
  createdAt: new Date(0),
  ...fields,
})

/** Same rules as prisma/seed.ts. */
export const defaultRules = (): BetRuleDBModel[] => [
  rule({
    id: 'champion',
    ruleType: RuleTypeEnum.champion,
    points: 3,
    priority: 1,
  }),
  rule({
    id: 'position',
    ruleType: RuleTypeEnum.position,
    points: 2,
    priority: 2,
  }),
  rule({
    id: 'zone',
    ruleType: RuleTypeEnum.zone,
    points: 1,
    priority: 3,
    ranges: [
      { rangeStart: 1, rangeEnd: 4 },
      { rangeStart: 5, rangeEnd: 16 },
      { rangeStart: 17, rangeEnd: 20 },
    ],
  }),
]
