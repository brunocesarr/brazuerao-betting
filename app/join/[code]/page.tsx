import JoinInvite from '@/components/join/JoinInvite'
import { getInvitePreview } from '@/repositories/user-bet-group.repository'
import type { Metadata } from 'next'

interface PageProps {
  params: Promise<{ code: string }>
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { code } = await params
  const invite = await getInvitePreview(code).catch(() => null)
  if (!invite) return { title: 'Convite inválido' }

  const title = `Entre no grupo "${invite.name}"`
  const description = `${invite.members} ${invite.members === 1 ? 'participante' : 'participantes'} já palpitaram a classificação do Brasileirão. Entre e monte a sua.`
  return {
    title,
    description,
    openGraph: { title, description, type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
    // Secret link: do not let search engines index it.
    robots: { index: false, follow: false },
  }
}

export default async function JoinPage({ params }: PageProps) {
  const { code } = await params
  const invite = await getInvitePreview(code).catch(() => null)

  return (
    <main className="grid min-h-screen place-items-center bg-[#1a1a1a] px-4 py-10">
      <JoinInvite code={code} invite={invite} />
    </main>
  )
}
