import { getInvitePreview } from '@/repositories/user-bet-group.repository'
import { ImageResponse } from 'next/og'

export const alt = 'Convite para o bolão do Brasileirão'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

/** Preview card shown by WhatsApp when the invite link is shared. */
export default async function Image({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const { code } = await params
  const invite = await getInvitePreview(code).catch(() => null)
  const name = invite?.name ?? 'Brazuerão'
  const members = invite?.members ?? 0

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: 80,
        background:
          'linear-gradient(135deg, #082123 0%, #0f1c1d 60%, #161616 100%)',
        color: 'white',
      }}
    >
      <div style={{ fontSize: 34, color: '#38cbd3', letterSpacing: 6 }}>
        ⚽ BRAZUERÃO · BRASILEIRÃO SÉRIE A
      </div>
      <div style={{ fontSize: 40, marginTop: 36, color: '#d1d5db' }}>
        Você foi convidado para o grupo
      </div>
      <div
        style={{
          fontSize: name.length > 24 ? 84 : 112,
          fontWeight: 800,
          marginTop: 12,
          lineHeight: 1.05,
        }}
      >
        {name.length > 48 ? `${name.slice(0, 47)}…` : name}
      </div>
      <div style={{ fontSize: 38, marginTop: 40, color: '#9ca3af' }}>
        {invite
          ? `${members} ${members === 1 ? 'participante' : 'participantes'} · monte a sua classificação`
          : 'Monte a sua classificação'}
      </div>
    </div>,
    size
  )
}
