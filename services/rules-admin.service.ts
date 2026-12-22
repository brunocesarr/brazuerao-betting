import { LocalStorageKeysCache } from '@/constants/local-storage.constants'
import { appBrazuerao } from '@/repositories/apiBrazuerao'
import localStorageService from '@/services/local-storage.service'

export type RuleTypeValue = 'EXACT_CHAMPION' | 'EXACT_POSITION' | 'ZONE_MATCH'

export interface RuleRangeInput {
  rangeStart: number
  rangeEnd: number
}

export interface RuleInput {
  ruleType: RuleTypeValue
  description: string
  points: number
  priority: number
  ranges?: RuleRangeInput[] | null
  isDefault: boolean
}

export interface AdminRule extends RuleInput {
  id: string
  isActive: boolean
  createdAt: string
  groupsCount: number
}

export interface RuleMutationResult {
  rule?: AdminRule
  groupsAffected: number
  refreshed: { year: number; groupIds: string[] }[]
  unchanged?: boolean
}

export interface GroupRuleSettings {
  ruleIds: string[]
  activeYear: number
  /** True when nobody bet yet: changes apply to the active season too. */
  appliesNow: boolean
}

export interface GroupRulesUpdateResult {
  changed: boolean
  ruleIds: string[]
  activeYear: number
  appliedNow: boolean
}

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

const toError = (status: number, data: unknown) =>
  new ApiRequestError(
    (data as { error?: string } | null)?.error ?? 'Falha na requisição',
    status
  )

/** Works whether the axios instance throws on 4xx/5xx or not. */
export async function call<T>(
  request: () => Promise<{ data: unknown; status: number }>
): Promise<T> {
  try {
    const response = await request()
    if (response.status >= 400) throw toError(response.status, response.data)
    return response.data as T
  } catch (error) {
    const response = (error as { response?: { status: number; data: unknown } })
      .response
    if (response) throw toError(response.status, response.data)
    throw error
  }
}

/** The rules list is cached client-side; drop it after any change. */
export const clearRulesCache = () =>
  localStorageService.deleteItem(LocalStorageKeysCache.GET_ALL_RULES)

// ----------------------------------------------------------------------------
// Site admin (catalog)
// ----------------------------------------------------------------------------

export async function listAdminRules(): Promise<AdminRule[]> {
  const data = await call<{ rules: AdminRule[] }>(() =>
    appBrazuerao.get('/admin/rules')
  )
  return Array.isArray(data?.rules) ? data.rules : []
}

export async function createRule(
  input: RuleInput,
  options: { linkToAllGroups?: boolean } = {}
): Promise<RuleMutationResult> {
  const result = await call<RuleMutationResult>(() =>
    appBrazuerao.post('/admin/rules', { ...input, ...options })
  )
  clearRulesCache()
  return result
}

export async function updateRule(
  ruleId: string,
  input: RuleInput
): Promise<RuleMutationResult> {
  const result = await call<RuleMutationResult>(() =>
    appBrazuerao.patch(`/admin/rules/${ruleId}`, input)
  )
  clearRulesCache()
  return result
}

export async function deleteRule(ruleId: string): Promise<RuleMutationResult> {
  const result = await call<RuleMutationResult>(() =>
    appBrazuerao.delete(`/admin/rules/${ruleId}`)
  )
  clearRulesCache()
  return result
}

// ----------------------------------------------------------------------------
// Group admin
// ----------------------------------------------------------------------------

export async function getGroupRuleSettings(
  groupId: string
): Promise<GroupRuleSettings> {
  return call<GroupRuleSettings>(() =>
    appBrazuerao.get(`/user/groups/${groupId}/rules`)
  )
}

export async function updateGroupRules(
  groupId: string,
  ruleIds: string[]
): Promise<GroupRulesUpdateResult> {
  return call<GroupRulesUpdateResult>(() =>
    appBrazuerao.put(`/user/groups/${groupId}/rules`, { ruleIds })
  )
}
