import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'private, no-store' }

/**
 * Whether the logged-in user is a site admin (User.isSiteAdmin). Only used
 * to show admin shortcuts in the UI; the /api/admin/* routes keep enforcing
 * access on their own with rejectUnlessAdmin.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id
    if (!userId) {
      return NextResponse.json(
        { isSiteAdmin: false },
        { status: 401, headers: NO_STORE }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isSiteAdmin: true },
    })

    return NextResponse.json(
      { isSiteAdmin: !!user?.isSiteAdmin },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('Erro ao verificar admin do site:', error)
    return NextResponse.json(
      { isSiteAdmin: false, error: 'Falha ao verificar permissões' },
      { status: 500, headers: NO_STORE }
    )
  }
}
