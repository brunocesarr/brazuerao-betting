'use client'

import {
  type ActiveSeasonStandings,
  getActiveSeasonStandings,
} from '@/services/standings.service'
import { type TeamPositionAPIResponse } from '@/types/api'
import { ArrowRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

const ZONE_SIZE = 4

const sortByPosition = (
  data: ActiveSeasonStandings
): ActiveSeasonStandings => ({
  ...data,
  table: [...data.table].sort((a, b) => a.position - b.position),
})

function TeamShield({ team }: { team: TeamPositionAPIResponse }) {
  const [broken, setBroken] = useState(false)

  if (!team.shield || broken) {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-white">
        {team.name.charAt(0)}
      </span>
    )
  }

  // `unoptimized`: external shields are served as-is (no remotePatterns
  // needed, no image optimizer cost).
  return (
    <Image
      unoptimized
      src={team.shield}
      alt=""
      width={28}
      height={28}
      loading="lazy"
      onError={() => setBroken(true)}
      className="h-7 w-7 shrink-0 object-contain"
    />
  )
}

function TeamRow({
  team,
  badgeClass,
}: {
  team: TeamPositionAPIResponse
  badgeClass: string
}) {
  return (
    <li className="flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-white/5">
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${badgeClass}`}
      >
        {team.position}
      </span>
      <TeamShield team={team} />
      <span className="flex-1 truncate font-medium">{team.name}</span>
      <span className="text-xs text-gray-400 tabular-nums">
        {team.played} J
      </span>
    </li>
  )
}

function StandingsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-64 animate-pulse rounded-2xl bg-white/5" />
      ))}
    </div>
  )
}

interface LiveStandingsProps {
  /** Active season year (to label a previous season's final table). */
  activeYear: number
  /**
   * Table rendered on the server. When given (even empty) it is used as is
   * and no request is made; null/undefined makes the component fetch it.
   */
  initialStandings?: ActiveSeasonStandings | null
  ctaHref: string
  ctaLabel: string
}

/**
 * Brasileirão table highlights (leader, G4, Z4) for the active season. Before
 * the new league starts it shows the previous season's final table, clearly
 * labelled with its year, instead of passing it off as the current one.
 */
export default function LiveStandings({
  activeYear,
  initialStandings = null,
  ctaHref,
  ctaLabel,
}: LiveStandingsProps) {
  const [standings, setStandings] = useState<ActiveSeasonStandings | null>(
    () => (initialStandings ? sortByPosition(initialStandings) : null)
  )
  const [failed, setFailed] = useState(false)
  /** The server already sent the table: no client request. */
  const hasServerData = useRef(initialStandings !== null)

  useEffect(() => {
    if (hasServerData.current) return
    let active = true

    getActiveSeasonStandings()
      .then((data) => {
        if (active) setStandings(sortByPosition(data))
      })
      .catch((error) => {
        console.error('[home] Failed to load standings:', error)
        if (active) setFailed(true)
      })

    return () => {
      active = false
    }
  }, [])

  const teams = standings?.table ?? null

  // No table (source down, or neither this nor last season available).
  if (failed || (teams && teams.length < ZONE_SIZE * 2)) return null

  const tableYear = standings?.year ?? activeYear
  const isPreviousSeason = !!standings && tableYear < activeYear
  const isFinal = !!standings && (standings.isFinal || isPreviousSeason)

  const rounds = teams ? 2 * (teams.length - 1) : 38
  const currentRound = teams ? Math.max(...teams.map((team) => team.played)) : 0
  const progress = isFinal
    ? 100
    : Math.min(100, Math.round((currentRound / rounds) * 100))

  const leader = teams?.[0]
  const topZone = teams?.slice(0, ZONE_SIZE) ?? []
  const bottomZone = teams?.slice(-ZONE_SIZE) ?? []

  const eyebrow = isFinal
    ? `Classificação final ${tableYear}`
    : `Brasileirão ${tableYear} ao vivo`
  const title = isFinal
    ? `Como terminou o Brasileirão ${tableYear}`
    : 'Como está a briga na tabela'

  return (
    <section className="py-16" aria-labelledby="live-standings-title">
      <div className="container mx-auto max-w-6xl px-4">
        <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold tracking-wide text-primary-300 uppercase">
              {standings && !isFinal && (
                <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                </span>
              )}
              {standings ? eyebrow : 'Brasileirão'}
            </p>
            <h2
              id="live-standings-title"
              className="text-3xl font-bold md:text-4xl"
            >
              {standings ? title : 'Como está a briga na tabela'}
            </h2>
            {isPreviousSeason && (
              <p className="mt-2 text-sm text-gray-400">
                O Brasileirão {activeYear} ainda não começou. Enquanto isso,
                relembre como terminou a temporada passada.
              </p>
            )}
          </div>

          {teams && (
            <div className="w-full md:w-72">
              <div className="mb-2 flex justify-between text-sm text-gray-300">
                <span>
                  {isFinal
                    ? 'Campeonato encerrado'
                    : `Rodada ${currentRound} de ${rounds}`}
                </span>
                <span className="tabular-nums">{progress}%</span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-white/10"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                aria-label="Andamento do campeonato"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary-400 to-yellow-400 transition-all duration-700"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {!teams ? (
          <StandingsSkeleton />
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {/* Leader / champion */}
            {leader && (
              <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-yellow-300/20 bg-gradient-to-br from-yellow-400/15 via-yellow-400/5 to-transparent p-6 text-center">
                <span className="mb-3 text-xs font-bold tracking-[0.2em] text-yellow-300 uppercase">
                  {isFinal ? `🏆 Campeão ${tableYear}` : '👑 Líder'}
                </span>
                {leader.shield ? (
                  <Image
                    unoptimized
                    src={leader.shield}
                    alt=""
                    width={72}
                    height={72}
                    className="mb-3 h-18 w-18 object-contain drop-shadow-xl"
                  />
                ) : (
                  <span className="mb-3 text-6xl" aria-hidden="true">
                    🛡️
                  </span>
                )}
                <p className="text-2xl font-extrabold">{leader.name}</p>
                <p className="mt-1 text-sm text-gray-300">
                  {leader.played} jogos disputados
                </p>
              </div>
            )}

            {/* G4 */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-2 flex items-center gap-2 px-3 text-sm font-semibold text-blue-300">
                <span
                  className="h-2 w-2 rounded-full bg-blue-400"
                  aria-hidden="true"
                />
                Zona da Libertadores
              </h3>
              <ol className="space-y-1">
                {topZone.map((team) => (
                  <TeamRow
                    key={team.name}
                    team={team}
                    badgeClass={
                      team.position === 1
                        ? 'bg-yellow-400 text-gray-900'
                        : 'bg-blue-500/20 text-blue-200'
                    }
                  />
                ))}
              </ol>
            </div>

            {/* Z4 */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-2 flex items-center gap-2 px-3 text-sm font-semibold text-red-300">
                <span
                  className="h-2 w-2 rounded-full bg-red-400"
                  aria-hidden="true"
                />
                {isFinal ? 'Rebaixados' : 'Zona de rebaixamento'}
              </h3>
              <ol className="space-y-1">
                {bottomZone.map((team) => (
                  <TeamRow
                    key={team.name}
                    team={team}
                    badgeClass="bg-red-500/20 text-red-200"
                  />
                ))}
              </ol>
            </div>
          </div>
        )}

        <div className="mt-8 text-center">
          <Link
            href={ctaHref}
            className="group inline-flex items-center gap-2 font-semibold text-yellow-300 transition-colors hover:text-yellow-200"
          >
            {ctaLabel}
            <ArrowRight
              className="h-4 w-4 transition-transform group-hover:translate-x-1"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    </section>
  )
}
