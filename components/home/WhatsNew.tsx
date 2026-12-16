import {
  CalendarClock,
  type LucideIcon,
  Rocket,
  TimerOff,
  Trophy,
  UserCog,
} from 'lucide-react'

interface Feature {
  icon: LucideIcon
  title: string
  description: string
}

const FEATURES: Feature[] = [
  {
    icon: CalendarClock,
    title: 'Temporadas e histórico',
    description:
      'Cada ano fica guardado. Consulte rankings e campeões das temporadas anteriores quando quiser.',
  },
  {
    icon: Trophy,
    title: 'Ranking final eternizado',
    description:
      'Ao fim do campeonato, o ranking do seu grupo vira o resultado oficial do ano. Sem discussão.',
  },
  {
    icon: UserCog,
    title: 'Mais de um admin',
    description:
      'O criador do grupo pode promover participantes para ajudar a aprovar membros e organizar o bolão.',
  },
  {
    icon: TimerOff,
    title: 'Controle do prazo',
    description:
      'Admins podem encerrar as apostas e finalizar o bolão do grupo na hora certa.',
  },
]

/** "New version is coming" announcement with this release's highlights. */
export default function WhatsNew() {
  return (
    <section
      id="novidades"
      className="scroll-mt-24 py-20"
      aria-labelledby="whats-new-title"
    >
      <div className="container mx-auto max-w-6xl px-4">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-primary-800 via-primary-900 to-[#101010] p-8 md:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-16 h-72 w-72 rounded-full bg-yellow-400/10 blur-3xl"
          />

          <div className="relative mb-10 max-w-2xl">
            <span className="mb-4 inline-flex items-center gap-2 rounded-full bg-yellow-400 px-3 py-1 text-xs font-bold tracking-wide text-gray-900 uppercase">
              <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
              Nova versão
            </span>
            <h2
              id="whats-new-title"
              className="mb-3 text-3xl font-bold md:text-4xl"
            >
              Uma nova versão do Brazuerão está chegando
            </h2>
            <p className="text-lg text-primary-100">
              Mais competição, mais controle para os grupos e a sua história
              guardada temporada após temporada.
            </p>
          </div>

          <ul className="relative grid gap-4 sm:grid-cols-2">
            {FEATURES.map((feature) => {
              const Icon = feature.icon
              return (
                <li
                  key={feature.title}
                  className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10">
                    <Icon
                      className="h-5 w-5 text-yellow-300"
                      aria-hidden="true"
                    />
                  </div>
                  <div>
                    <h3 className="mb-1 flex items-center gap-2 font-bold">
                      {feature.title}
                      <span className="rounded-full bg-primary-400/20 px-2 py-0.5 text-[10px] font-bold tracking-wide text-primary-200 uppercase">
                        Novo
                      </span>
                    </h3>
                    <p className="text-sm leading-relaxed text-gray-300">
                      {feature.description}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>

          <p className="relative mt-8 text-center text-sm text-primary-100/80">
            E tem mais vindo por aí. Fique ligado! 👀
          </p>
        </div>
      </div>
    </section>
  )
}
