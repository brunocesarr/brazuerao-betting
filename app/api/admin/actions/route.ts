import { listSiteAdminActions } from '@/lib/admin-audit'
import { rejectUnlessAdmin } from '@/lib/admin-auth'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/** Site-wide admin log (seasons, team lists, global rules). Site admins only. */
export async function GET(request: NextRequest) {
  const denied = await rejectUnlessAdmin(request)
  if (denied) return denied

  try {
    return NextResponse.json(
      { actions: await listSiteAdminActions() },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (error) {
    console.error('Erro ao buscar o histórico de ações:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar o histórico de ações' },
      { status: 500 }
    )
  }
}
