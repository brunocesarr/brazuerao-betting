import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import {
  getAllPublicUserGroups,
  getUserGroups,
} from '@/repositories/user-bet-group.repository'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'

/**
 * Groups whose rankings the caller can browse. With `?season=YYYY`, only
 * groups that took part in that season are returned.
 */
export async function GET(request: Request) {
  try {
    const seasonParam = new URL(request.url).searchParams.get('season')
    const season = seasonParam == null ? null : parseInt(seasonParam)
    if (season !== null && !Number.isInteger(season)) {
      return NextResponse.json({ error: 'Temporada inválida' }, { status: 400 })
    }

    const inSeason = async <T extends { groupId: string }>(groups: T[]) => {
      if (season === null) return groups
      const rows = await prisma.groupSeason.findMany({
        where: { year: season },
        select: { groupId: true },
      })
      const ids = new Set(rows.map((row) => row.groupId))
      return groups.filter((group) => ids.has(group.groupId))
    }

    const publicGroups = await getAllPublicUserGroups()

    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ groups: await inSeason(publicGroups) })
    }

    const userGroups = await getUserGroups(session.user.id)

    return NextResponse.json({
      groups: await inSeason([
        ...userGroups,
        ...publicGroups.filter(
          (group) =>
            !userGroups.some((userGroup) => userGroup.groupId === group.groupId)
        ),
      ]),
    })
  } catch (error) {
    console.error('Erro ao buscar grupos para classificação:', error)
    return NextResponse.json(
      { error: 'Falha ao buscar grupos para classificação' },
      { status: 500 }
    )
  }
}
