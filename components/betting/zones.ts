/**
 * Visual zones of the Brasileirão table used on the betting page. They are
 * only a guide for the user (qualification spots can change with the
 * regulations); scoring does not depend on them.
 * Classes are written in full so Tailwind can detect them.
 */
export type BetZoneId =
  | 'champion'
  | 'libertadores'
  | 'pre-libertadores'
  | 'sul-americana'
  | 'neutral'
  | 'relegation'

export interface BetZone {
  id: BetZoneId
  label: string
  bar: string
  badge: string
  dot: string
  row: string
}

export const BET_ZONES: Record<BetZoneId, BetZone> = {
  champion: {
    id: 'champion',
    label: 'Campeão',
    bar: 'bg-yellow-400',
    badge:
      'bg-gradient-to-br from-yellow-300 to-yellow-600 text-primary-900 shadow-[0_0_16px_rgba(250,204,21,0.35)]',
    dot: 'bg-yellow-400',
    row: 'border-yellow-400/30 bg-yellow-400/[0.06]',
  },
  libertadores: {
    id: 'libertadores',
    label: 'Libertadores',
    bar: 'bg-primary-400',
    badge: 'bg-primary-500 text-white',
    dot: 'bg-primary-400',
    row: 'border-primary-400/25 bg-primary-500/[0.07]',
  },
  'pre-libertadores': {
    id: 'pre-libertadores',
    label: 'Pré-Libertadores',
    bar: 'bg-primary-200',
    badge: 'bg-primary-200 text-primary-900',
    dot: 'bg-primary-200',
    row: 'border-primary-200/20 bg-primary-200/[0.04]',
  },
  'sul-americana': {
    id: 'sul-americana',
    label: 'Sul-Americana',
    bar: 'bg-purple-500',
    badge: 'bg-purple-600 text-white',
    dot: 'bg-purple-500',
    row: 'border-purple-500/20 bg-purple-500/[0.05]',
  },
  neutral: {
    id: 'neutral',
    label: 'Meio de tabela',
    bar: 'bg-white/10',
    badge: 'bg-white/10 text-gray-200',
    dot: 'bg-white/30',
    row: 'border-white/10 bg-white/[0.03]',
  },
  relegation: {
    id: 'relegation',
    label: 'Rebaixamento',
    bar: 'bg-red-500',
    badge: 'bg-red-600 text-white',
    dot: 'bg-red-500',
    row: 'border-red-500/25 bg-red-500/[0.06]',
  },
}

/** Zones shown in the legend, top to bottom. */
export const LEGEND_ZONES: BetZone[] = [
  BET_ZONES.champion,
  BET_ZONES.libertadores,
  BET_ZONES['pre-libertadores'],
  BET_ZONES['sul-americana'],
  BET_ZONES.relegation,
]

/** Number of relegated teams (Série A: last 4). */
export const RELEGATION_SPOTS = 4

export function getBetZone(position: number, total: number): BetZone {
  if (total < 8) return BET_ZONES.neutral
  if (position === 1) return BET_ZONES.champion
  if (position <= 4) return BET_ZONES.libertadores
  if (position <= 6) return BET_ZONES['pre-libertadores']
  if (position > total - RELEGATION_SPOTS) return BET_ZONES.relegation
  if (position <= 12) return BET_ZONES['sul-americana']
  return BET_ZONES.neutral
}
