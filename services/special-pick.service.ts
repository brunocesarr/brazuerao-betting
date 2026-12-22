import { withAPIErrorHandling } from '@/lib/errors'
import { appBrazuerao } from '@/repositories/apiBrazuerao'
import {
  type GroupSpecialPicks,
  type SpecialPick,
  type SpecialPickKind,
} from '@/types/domain'
import { type AxiosResponse } from 'axios'

const API_SOURCE = 'Brazuerao API/bets/special'

/** Defensive: the client throws on non-2xx, so this only guards odd bodies. */
function ensureOk<T>(response: AxiosResponse<T & { error?: string }>): T {
  if (response.status >= 400) {
    throw new Error(response.data?.error ?? 'Falha na requisição.')
  }
  return response.data
}

/** Everyone's extra picks in a group (season defaults to the active one). */
export async function getGroupSpecialPicks(
  groupId: string,
  season?: number
): Promise<GroupSpecialPicks> {
  return withAPIErrorHandling(async () => {
    const response = await appBrazuerao.get('/bets/special', {
      params: { groupId, ...(season ? { season } : {}) },
    })
    return ensureOk<GroupSpecialPicks>(response)
  }, API_SOURCE)
}

export async function saveSpecialPick(input: {
  groupId: string
  kind: SpecialPickKind
  team: string
  position: number
}): Promise<void> {
  return withAPIErrorHandling(async () => {
    ensureOk(await appBrazuerao.put('/bets/special', input))
  }, API_SOURCE)
}

export async function deleteSpecialPick(
  groupId: string,
  kind: SpecialPickKind
): Promise<void> {
  return withAPIErrorHandling(async () => {
    ensureOk(
      await appBrazuerao.delete('/bets/special', { data: { groupId, kind } })
    )
  }, API_SOURCE)
}

export async function contestSpecialPick(
  pickId: string,
  reason: string
): Promise<void> {
  return withAPIErrorHandling(async () => {
    ensureOk(
      await appBrazuerao.post(`/bets/special/${pickId}/contest`, { reason })
    )
  }, `${API_SOURCE}/${pickId}/contest`)
}

export async function withdrawSpecialPickContest(
  pickId: string
): Promise<void> {
  return withAPIErrorHandling(async () => {
    ensureOk(await appBrazuerao.delete(`/bets/special/${pickId}/contest`))
  }, `${API_SOURCE}/${pickId}/contest`)
}

export async function reviewSpecialPick(
  pickId: string,
  action: 'DENY' | 'KEEP',
  note?: string
): Promise<SpecialPick> {
  return withAPIErrorHandling(async () => {
    const data = ensureOk<{ pick: SpecialPick }>(
      await appBrazuerao.post(`/bets/special/${pickId}/review`, {
        action,
        note,
      })
    )
    return data.pick
  }, `${API_SOURCE}/${pickId}/review`)
}
