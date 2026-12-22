/**
 * Actions recorded in the admin log (AdminAction.action) and how they read
 * on screen. Client-safe: no server imports.
 */
export const ADMIN_ACTION_LABELS = {
  MEMBER_APPROVED: 'aprovou a entrada de',
  MEMBER_REJECTED: 'recusou ou removeu',
  MEMBER_PENDING: 'voltou para pendente a solicitação de',
  MEMBER_UNBLOCKED: 'desbloqueou',
  GROUP_ADMIN_GRANTED: 'tornou administrador',
  GROUP_ADMIN_REVOKED: 'tirou o cargo de administrador de',
  SPECIAL_PICK_DENIED: 'negou a aposta extra de',
  SPECIAL_PICK_KEPT: 'manteve a aposta extra de',
  GROUP_SETTINGS_UPDATED: 'alterou as configurações do grupo',
  GROUP_RULES_UPDATED: 'alterou as regras do grupo',
  GROUP_BETS_CLOSED: 'encerrou as apostas',
  GROUP_SEASON_FINALIZED: 'finalizou o bolão',
  SEASON_CLOSED: 'fechou a temporada',
  SEASON_ROLLED_OVER: 'abriu a próxima temporada',
  SEASON_TEAMS_SET: 'definiu os times da temporada',
  SEASON_TEAMS_CLEARED: 'apagou a lista de times da temporada',
  RULE_CREATED: 'criou a regra',
  RULE_UPDATED: 'alterou a regra',
  RULE_DELETED: 'apagou a regra',
  TEAM_SAVED: 'salvou o time',
  TEAM_DELETED: 'apagou o time',
} as const

export type AdminActionType = keyof typeof ADMIN_ACTION_LABELS

export const isAdminActionType = (value: string): value is AdminActionType =>
  value in ADMIN_ACTION_LABELS
