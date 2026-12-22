import {
  ADMIN_ACTION_LABELS,
  isAdminActionType,
} from '@/constants/admin-actions.constants'

/** Names of the group settings fields, as the log shows them. */
const SETTING_LABELS: Record<string, string> = {
  name: 'nome',
  challenge: 'desafio',
  isPrivate: 'grupo privado',
  allowPublicViewing: 'ranking visível para todos',
  deadlineAt: 'prazo das apostas',
  bonusRuleEnabled: 'bônus do time do coração',
  kamikazeRuleEnabled: 'kamikaze',
  bonusPoints: 'pontos do bônus',
  kamikazeMultiplier: 'multiplicador do kamikaze',
  kamikazePenalty: 'pontos perdidos no kamikaze',
  secondHalfEnabled: 'mini-bolão do 2º turno',
  secondHalfDeadlineAt: 'prazo do mini-bolão',
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T/

const formatValue = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'sim' : 'não'
  if (typeof value === 'string' && ISO_DATE.test(value)) {
    return new Date(value).toLocaleString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  return String(value)
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

export interface AdminLogLine {
  /** "Ana negou a aposta extra de Bia". */
  sentence: string
  /** Extra lines: what changed, the note, etc. */
  details: string[]
}

/** Turns a log entry into readable text (pt-BR). */
export function describeAdminAction(entry: {
  action: string
  actorName: string | null
  targetName: string | null
  details: unknown
}): AdminLogLine {
  const actor = entry.actorName ?? 'Alguém'
  const verb = isAdminActionType(entry.action)
    ? ADMIN_ACTION_LABELS[entry.action]
    : entry.action.toLowerCase()
  const sentence = [actor, verb, entry.targetName].filter(Boolean).join(' ')

  const details = asRecord(entry.details)
  const lines: string[] = []

  switch (entry.action) {
    case 'GROUP_SETTINGS_UPDATED': {
      for (const [field, change] of Object.entries(asRecord(details.changes))) {
        const { from, to } = asRecord(change)
        lines.push(
          `${SETTING_LABELS[field] ?? field}: ${formatValue(from)} → ${formatValue(to)}`
        )
      }
      break
    }
    case 'SPECIAL_PICK_DENIED':
    case 'SPECIAL_PICK_KEPT': {
      const kind = details.kind === 'KAMIKAZE' ? 'Kamikaze' : 'Bônus'
      if (details.team) {
        lines.push(`${kind}: ${details.team} em ${details.position}º`)
      }
      if (details.note) lines.push(`Motivo: ${details.note}`)
      break
    }
    case 'GROUP_RULES_UPDATED': {
      const ids = Array.isArray(details.ruleIds) ? details.ruleIds : []
      lines.push(`${ids.length} regra(s) ativa(s)`)
      break
    }
    case 'GROUP_SEASON_FINALIZED':
    case 'SEASON_CLOSED': {
      if (details.force) {
        lines.push(
          'Forçado: valeu mesmo com a tabela incompleta ou times com nome desconhecido'
        )
      }
      if (typeof details.participants === 'number') {
        lines.push(`${details.participants} participante(s)`)
      }
      if (details.handTypedTable) lines.push('Tabela final digitada à mão')
      break
    }
  }

  return { sentence, details: lines }
}
