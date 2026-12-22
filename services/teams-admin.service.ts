import { appBrazuerao } from '@/repositories/apiBrazuerao'
import { call } from '@/services/rules-admin.service'

export interface AdminTeam {
  id: string
  slug: string
  name: string
  sofascoreId: number | null
  aliases: string[]
  updatedAt: string
}

export interface TeamInput {
  name: string
  slug?: string
  sofascoreId?: number | null
  aliases: string[]
}

export async function listAdminTeams() {
  return call<{ teams: AdminTeam[]; builtIn: Record<string, string> }>(() =>
    appBrazuerao.get('/admin/teams')
  )
}

export async function createTeam(input: TeamInput) {
  return call<{ team: AdminTeam }>(() =>
    appBrazuerao.post('/admin/teams', input)
  )
}

export async function updateTeam(id: string, input: TeamInput) {
  return call<{ team: AdminTeam }>(() =>
    appBrazuerao.patch(`/admin/teams/${id}`, input)
  )
}

export async function deleteTeam(id: string) {
  return call<{ deleted: true }>(() =>
    appBrazuerao.delete(`/admin/teams/${id}`)
  )
}
