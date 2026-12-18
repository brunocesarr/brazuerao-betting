import { ImageResponse } from 'next/og'
import type { NextRequest } from 'next/server'

const ALLOWED = new Set([180, 192, 512])

/**
 * PWA / home-screen icon drawn on the fly (no binary assets to maintain).
 * `?maskable=1` keeps the art inside the 80% safe zone.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ size: string }> }
) {
  const { size: raw } = await params
  const size = Number(raw)
  if (!ALLOWED.has(size)) return new Response('Not found', { status: 404 })

  const maskable = request.nextUrl.searchParams.get('maskable') === '1'
  const art = size * (maskable ? 0.5 : 0.62)

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #0b3a3d 0%, #082123 100%)',
        borderRadius: maskable ? 0 : size * 0.22,
        fontSize: art,
      }}
    >
      ⚽
    </div>,
    { width: size, height: size }
  )
}
