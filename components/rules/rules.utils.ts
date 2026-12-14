import { RuleTypeEnum } from '@/constants/constants'
import { Crown, Layers, Target, type LucideIcon } from 'lucide-react'

/** Série A table size; ranges are clamped to it (same as the scoring). */
export const DEFAULT_TABLE_SIZE = 20

export interface RuleRange {
  rangeStart: number
  rangeEnd: number
}

/** Common shape of default rules (/api/rules) and group season rules. */
export interface DisplayRule {
  id: string
  ruleType: RuleTypeEnum | string
  description: string
  points: number
  priority: number
  ranges?: RuleRange[]
  /** Teams scored by this rule may also score in later rules. */
  cumulative?: boolean
}

interface RuleLike {
  id: string
  ruleType: string
  description: string
  points: number
  priority: number
  ranges?: RuleRange[] | null
  cumulative?: boolean
}

export function toDisplayRules(rules: RuleLike[]): DisplayRule[] {
  return [...rules]
    .sort((a, b) => a.priority - b.priority)
    .map((rule) => ({
      id: rule.id,
      ruleType: rule.ruleType,
      description: rule.description,
      points: rule.points,
      priority: rule.priority,
      ranges: rule.ranges ?? undefined,
      cumulative: !!rule.cumulative,
    }))
}

export interface RuleTypeMeta {
  label: string
  icon: LucideIcon
  /** Icon/badge accent. */
  accent: string
  /** Covered cell in the table map (two shades alternate between ranges). */
  cell: [string, string]
  dot: string
}

/** Classes written in full so Tailwind can detect them. */
export const RULE_TYPE_META: Record<string, RuleTypeMeta> = {
  [RuleTypeEnum.champion]: {
    label: 'Campeão',
    icon: Crown,
    accent: 'bg-yellow-400/15 text-yellow-300 border-yellow-400/30',
    cell: ['bg-yellow-400 text-primary-900', 'bg-yellow-300 text-primary-900'],
    dot: 'bg-yellow-400',
  },
  [RuleTypeEnum.position]: {
    label: 'Posição exata',
    icon: Target,
    accent: 'bg-primary-500/15 text-primary-200 border-primary-400/30',
    cell: ['bg-primary-500 text-white', 'bg-primary-400 text-primary-900'],
    dot: 'bg-primary-400',
  },
  [RuleTypeEnum.zone]: {
    label: 'Zona',
    icon: Layers,
    accent: 'bg-purple-500/15 text-purple-200 border-purple-500/30',
    cell: ['bg-purple-600 text-white', 'bg-purple-500 text-white'],
    dot: 'bg-purple-500',
  },
}

const FALLBACK_META: RuleTypeMeta = {
  label: 'Regra',
  icon: Target,
  accent: 'bg-white/10 text-gray-200 border-white/15',
  cell: ['bg-white/40 text-primary-900', 'bg-white/30 text-primary-900'],
  dot: 'bg-white/40',
}

export const getRuleMeta = (ruleType: string) =>
  RULE_TYPE_META[ruleType] ?? FALLBACK_META

export const formatPoints = (points: number) =>
  `${points} ${Math.abs(points) === 1 ? 'ponto' : 'pontos'}`

export const formatRange = ({ rangeStart, rangeEnd }: RuleRange) =>
  rangeStart === rangeEnd ? `${rangeStart}º` : `${rangeStart}º ao ${rangeEnd}º`

/** Valid ranges clamped to the table (mirrors scoring.service). */
export function sanitizeRanges(
  ranges: RuleRange[] | undefined,
  tableSize: number
): RuleRange[] {
  return (ranges ?? [])
    .map((range) => ({
      rangeStart: Math.max(1, Math.trunc(Number(range?.rangeStart))),
      rangeEnd: Math.min(tableSize, Math.trunc(Number(range?.rangeEnd))),
    }))
    .filter(
      (range) =>
        Number.isFinite(range.rangeStart) &&
        Number.isFinite(range.rangeEnd) &&
        range.rangeStart <= range.rangeEnd
    )
}

/** Position -> index of the range that covers it, for the table map. */
export function coveredPositions(
  rule: DisplayRule,
  tableSize: number
): Map<number, number> {
  const covered = new Map<number, number>()

  if (rule.ruleType === RuleTypeEnum.champion) {
    covered.set(1, 0)
    return covered
  }

  const ranges = sanitizeRanges(rule.ranges, tableSize)
  if (ranges.length === 0) {
    for (let p = 1; p <= tableSize; p++) covered.set(p, 0)
    return covered
  }

  ranges.forEach((range, index) => {
    for (let p = range.rangeStart; p <= range.rangeEnd; p++) {
      if (!covered.has(p)) covered.set(p, index)
    }
  })
  return covered
}

/** Plain-language explanation of a rule. */
export function explainRule(rule: DisplayRule, tableSize: number): string {
  const ranges = sanitizeRanges(rule.ranges, tableSize)

  switch (rule.ruleType) {
    case RuleTypeEnum.champion:
      return 'Acerte o campeão: o time que você colocar em 1º termina o Brasileirão em 1º.'
    case RuleTypeEnum.position:
      return ranges.length > 0
        ? `Acerte a posição exata dos times entre ${ranges.map(formatRange).join(', ')}. Vale por time.`
        : 'Acerte a posição exata de qualquer time da tabela. Vale por time.'
    case RuleTypeEnum.zone:
      return ranges.length > 0
        ? `Acerte quais times terminam em cada faixa (${ranges.map(formatRange).join(', ')}), sem importar a ordem dentro dela. Vale por time.`
        : 'Acerte quais times terminam em cada faixa, sem importar a ordem dentro dela.'
    default:
      return rule.description
  }
}
