import { authOptions } from '@/lib/auth'
import { getFinalStandingsForGroup } from '@/lib/final-standings'
import { canViewGroup } from '@/lib/group-access'
import { prisma } from '@/lib/prisma'
import { resolveSeasonYear } from '@/lib/season'
import { getFrozenLeaderboard } from '@/repositories/group-season.repository'
import { buildRecap, type RecapPick } from '@/utils/recap.utils'
import { getServerSession } from 'next-auth'
import { ImageResponse } from 'next/og'
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const MEDALS = ['🥇', '🥈', '🥉']

const pickLine = (pick: RecapPick | null, emptyText: string) =>
  pick
    ? `${pick.team} · apostou ${pick.predicted}º, terminou ${pick.finishedAt}º`
    : emptyText

/**
 * Shareable season recap card (1080x1350 PNG): final podium of the group and
 * the viewer's own result, best and worst picks. Closed seasons only.
 * `?userId=` selects whose card to draw (default: the signed-in user).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ groupId: string }> }
) {
  try {
    const { groupId } = await params
    const session = await getServerSession(authOptions)

    if (!(await canViewGroup(groupId, session?.user?.id))) {
      return NextResponse.json(
        { error: 'Grupo não encontrado' },
        { status: 404 }
      )
    }

    const search = new URL(request.url).searchParams
    const season = await resolveSeasonYear(search.get('season'))
    const userId = search.get('userId') ?? session?.user?.id ?? null

    const [frozen, finalStandings, group] = await Promise.all([
      getFrozenLeaderboard(groupId, season),
      getFinalStandingsForGroup(groupId, season),
      prisma.betGroup.findUnique({
        where: { id: groupId },
        select: { name: true },
      }),
    ])

    if (!frozen || frozen.length === 0 || !group) {
      return NextResponse.json(
        { error: 'O resumo fica disponível quando a temporada é encerrada' },
        { status: 409 }
      )
    }

    const podium = frozen.slice(0, 3)
    const mine = userId ? frozen.find((row) => row.userId === userId) : null
    const recap = mine
      ? buildRecap(mine.predictions, finalStandings.table)
      : null

    const image = new ImageResponse(
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          padding: 72,
          background:
            'linear-gradient(160deg, #082123 0%, #0f1c1d 55%, #161616 100%)',
          color: 'white',
        }}
      >
        <div style={{ fontSize: 30, color: '#38cbd3', letterSpacing: 5 }}>
          ⚽ BRAZUERÃO · {season}
        </div>
        <div
          style={{
            fontSize: group.name.length > 22 ? 64 : 84,
            fontWeight: 800,
            marginTop: 20,
            lineHeight: 1.05,
          }}
        >
          {group.name.length > 40 ? `${group.name.slice(0, 39)}…` : group.name}
        </div>

        <div style={{ fontSize: 32, color: '#9ca3af', marginTop: 56 }}>
          PÓDIO
        </div>
        <div
          style={{ display: 'flex', flexDirection: 'column', marginTop: 16 }}
        >
          {podium.map((row, index) => (
            <div
              key={row.userId}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 44,
                padding: '18px 28px',
                marginBottom: 14,
                borderRadius: 24,
                background:
                  row.userId === userId
                    ? 'rgba(56,203,211,0.22)'
                    : 'rgba(255,255,255,0.06)',
              }}
            >
              <span>
                {MEDALS[index]} {row.username.slice(0, 22)}
              </span>
              <span style={{ fontWeight: 800 }}>{row.totalScore} pts</span>
            </div>
          ))}
        </div>

        {mine && recap && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              marginTop: 28,
              padding: 36,
              borderRadius: 28,
              background: 'rgba(255,255,255,0.06)',
            }}
          >
            <div style={{ fontSize: 32, color: '#9ca3af' }}>
              {mine.username.slice(0, 22).toUpperCase()}
            </div>
            <div style={{ fontSize: 64, fontWeight: 800, marginTop: 6 }}>
              {mine.position}º lugar · {mine.totalScore} pts
            </div>
            <div style={{ fontSize: 30, marginTop: 22, color: '#86efac' }}>
              ✅ Melhor palpite: {pickLine(recap.best, '—')}
            </div>
            <div style={{ fontSize: 30, marginTop: 12, color: '#fca5a5' }}>
              ❌ Pior palpite: {pickLine(recap.worst, '—')}
            </div>
            <div style={{ fontSize: 28, marginTop: 12, color: '#d1d5db' }}>
              {recap.exactCount}{' '}
              {recap.exactCount === 1 ? 'posição exata' : 'posições exatas'}
            </div>
          </div>
        )}
      </div>,
      { width: 1080, height: 1350 }
    )

    image.headers.set('Cache-Control', 'private, max-age=300')
    return image
  } catch (error) {
    console.error('Erro ao gerar o resumo da temporada:', error)
    return NextResponse.json(
      { error: 'Falha ao gerar o resumo' },
      { status: 500 }
    )
  }
}
