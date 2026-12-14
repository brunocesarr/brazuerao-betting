import { ListOrdered, Trophy, Users } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'

interface AuthShellProps {
  eyebrow: string
  title: string
  subtitle: string
  children: ReactNode
  footer?: ReactNode
  /** Extra content under the steps on the brand panel (desktop). */
  aside?: ReactNode
}

const STEPS = [
  {
    icon: ListOrdered,
    title: 'Monte sua classificação',
    text: 'Ordene os 20 times do campeão ao rebaixado antes do prazo.',
  },
  {
    icon: Users,
    title: 'Dispute com a galera',
    text: 'Crie um grupo, chame os amigos e acompanhe o ranking ao vivo.',
  },
  {
    icon: Trophy,
    title: 'Quem perde paga a prenda',
    text: 'O grupo define o desafio. A prenda é prenda, tem que pagar!',
  },
]

function Logo({ size = 48 }: { size?: number }) {
  return (
    <span
      className="from-primary-300 to-primary-600 relative grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br p-[2px] shadow-[0_0_30px_rgba(56,203,211,0.25)]"
      style={{ width: size, height: size }}
    >
      <span className="relative grid h-full w-full place-items-center rounded-[14px] bg-[#0f1c1d]">
        <Image
          src="/logo.ico"
          alt="Brazuerão"
          width={Math.round(size * 0.62)}
          height={Math.round(size * 0.62)}
          priority
        />
      </span>
    </span>
  )
}

/** Shared layout for the auth pages: brand panel + form card. */
export default function AuthShell({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
  aside,
}: AuthShellProps) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#1a1a1a]">
      {/* Background glow */}
      <div
        aria-hidden
        className="bg-primary-500/15 pointer-events-none absolute -top-40 -left-40 h-[28rem] w-[28rem] rounded-full blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-40 -bottom-40 h-[28rem] w-[28rem] rounded-full bg-purple-600/10 blur-3xl"
      />

      <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-16 lg:py-16">
        {/* Brand panel (desktop) */}
        <aside className="hidden lg:block">
          <Link href="/" className="inline-flex items-center gap-3">
            <Logo size={52} />
            <span>
              <span className="block text-xl font-black tracking-tight text-white">
                Brazuerão
              </span>
              <span className="text-primary-300 block text-[11px] font-semibold tracking-[0.2em] uppercase">
                Bolão do Brasileirão
              </span>
            </span>
          </Link>

          <h2 className="mt-10 max-w-md text-4xl leading-tight font-black tracking-tight text-white">
            Quem entende de futebol{' '}
            <span className="text-gradient-primary">prova na tabela.</span>
          </h2>
          <p className="mt-4 max-w-md text-gray-400">
            Palpite a classificação final do Brasileirão, dispute com os amigos
            e acompanhe cada rodada.
          </p>

          <ol className="mt-10 max-w-md space-y-3">
            {STEPS.map(({ icon: Icon, title, text }, index) => (
              <li
                key={title}
                className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <span className="bg-primary-500/15 text-primary-300 grid h-10 w-10 shrink-0 place-items-center rounded-xl">
                  <Icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="text-[11px] font-semibold tracking-wider text-gray-500 uppercase">
                    Passo {index + 1}
                  </span>
                  <span className="block font-semibold text-white">
                    {title}
                  </span>
                  <span className="block text-sm text-gray-400">{text}</span>
                </span>
              </li>
            ))}
          </ol>

          {aside && <div className="mt-6 max-w-md">{aside}</div>}
        </aside>

        {/* Form */}
        <main className="mx-auto w-full max-w-md lg:max-w-none">
          <div className="mb-6 flex flex-col items-center text-center lg:hidden">
            <Link href="/" aria-label="Início">
              <Logo size={56} />
            </Link>
          </div>

          <div className="animate-slide-in-up border-primary-500/20 overflow-hidden rounded-3xl border bg-[#141414]/95 shadow-2xl backdrop-blur">
            <div className="from-primary-800 relative overflow-hidden border-b border-white/10 bg-gradient-to-br via-[#0f1c1d] to-[#141414] px-6 py-6 sm:px-8">
              <div
                aria-hidden
                className="bg-primary-500/20 pointer-events-none absolute -top-16 -right-10 h-40 w-40 rounded-full blur-3xl"
              />
              <p className="text-primary-300 relative text-[11px] font-semibold tracking-[0.2em] uppercase">
                {eyebrow}
              </p>
              <h1 className="relative mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
                {title}
              </h1>
              <p className="relative mt-1 text-sm text-gray-300">{subtitle}</p>
            </div>

            <div className="px-6 py-6 sm:px-8 sm:py-7">{children}</div>

            {footer && (
              <div className="border-t border-white/10 bg-black/20 px-6 py-4 text-center text-sm text-gray-400 sm:px-8">
                {footer}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
