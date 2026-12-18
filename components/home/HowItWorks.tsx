'use client'

import { getAllBetRules } from '@/services/brazuerao.service'
import { type RuleBet } from '@/types/domain'
import { ListOrdered, type LucideIcon, Trophy, Users } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface Step {
  icon: LucideIcon
  title: string
  description: string
}

const STEPS: Step[] = [
  {
    icon: ListOrdered,
    title: 'Monte sua tabela',
    description:
      'Arraste os 20 times na ordem em que você acha que eles vão terminar o campeonato.',
  },
  {
    icon: Users,
    title: 'Entre num grupo',
    description:
      'Crie um grupo privado com os amigos ou participe de grupos públicos.',
  },
  {
    icon: Trophy,
    title: 'Pontue e suba no ranking',
    description:
      'A cada rodada o ranking do grupo é atualizado. No fim, o campeão fica guardado no histórico.',
  },
]

export default function HowItWorks() {
  const [rules, setRules] = useState<RuleBet[]>([])

  useEffect(() => {
    let active = true
    getAllBetRules()
      .then((data) => {
        if (!active || !Array.isArray(data)) return
        setRules(
          data
            .filter((rule) => rule.isActive && rule.isDefault)
            .sort((a, b) => a.priority - b.priority)
            .slice(0, 3)
        )
      })
      .catch((error) => console.error('[home] Failed to load rules:', error))
    return () => {
      active = false
    }
  }, [])

  return (
    <section
      id="como-funciona"
      className="scroll-mt-24 border-y border-white/5 bg-black/20 py-20"
      aria-labelledby="how-it-works-title"
    >
      <div className="container mx-auto max-w-6xl px-4">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <p className="mb-2 text-sm font-semibold tracking-wide text-primary-300 uppercase">
            Como funciona
          </p>
          <h2
            id="how-it-works-title"
            className="text-3xl font-bold md:text-4xl"
          >
            Três passos para entrar na disputa
          </h2>
        </div>

        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS.map((step, index) => {
            const Icon = step.icon
            return (
              <li
                key={step.title}
                className="relative rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition-transform duration-300 hover:-translate-y-1"
              >
                <span
                  aria-hidden="true"
                  className="absolute top-4 right-5 text-5xl font-extrabold text-white/5"
                >
                  {index + 1}
                </span>
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-primary-400 to-primary-600 shadow-lg">
                  <Icon className="h-6 w-6 text-white" aria-hidden="true" />
                </div>
                <h3 className="mb-2 text-xl font-bold">{step.title}</h3>
                <p className="leading-relaxed text-gray-300">
                  {step.description}
                </p>
              </li>
            )
          })}
        </ol>

        {rules.length > 0 && (
          <div className="mt-12 rounded-2xl border border-yellow-300/15 bg-yellow-300/[0.04] p-6">
            <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <h3 className="text-lg font-bold">Como pontuar</h3>
              <Link
                href="/rules"
                className="text-sm font-semibold text-yellow-300 hover:underline"
              >
                Ver regras completas →
              </Link>
            </div>
            <ul className="grid gap-3 md:grid-cols-3">
              {rules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex items-start gap-3 rounded-xl bg-black/20 p-4"
                >
                  <span className="shrink-0 rounded-lg bg-yellow-400 px-2.5 py-1 text-sm font-extrabold text-gray-900">
                    +{rule.points}
                  </span>
                  <span className="text-sm text-gray-200">
                    {rule.description}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
