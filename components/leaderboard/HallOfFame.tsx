'use client'

import {
  MEDAL_IDS,
  type MedalId,
  MEDALS,
} from '@/constants/achievements.constants'
import { cn } from '@/lib/utils'
import { getGroupAchievements } from '@/services/brazuerao.service'
import { type GroupAchievementsAPIResponse } from '@/types/api'
import { type Award, type HallOfFameEntry } from '@/utils/achievements.utils'
import {
  Bomb,
  ChevronDown,
  Crosshair,
  Crown,
  Flashlight,
  Heart,
  type LucideIcon,
  Medal,
  Skull,
  Sparkles,
} from 'lucide-react'
import { useSession } from 'next-auth/react'
import { useEffect, useState } from 'react'

interface HallOfFameProps {
  groupId: string
}

/** Icon + colors per medal. The label always goes with them (never color alone). */
const MEDAL_STYLE: Record<MedalId, { icon: LucideIcon; tone: string }> = {
  champion: { icon: Crown, tone: 'bg-yellow-300/10 text-yellow-300' },
  nostradamus: { icon: Sparkles, tone: 'bg-purple-400/10 text-purple-300' },
  kamikaze: { icon: Bomb, tone: 'bg-red-400/10 text-red-300' },
  bonus: { icon: Heart, tone: 'bg-pink-400/10 text-pink-300' },
  sniper: { icon: Crosshair, tone: 'bg-primary-400/10 text-primary-300' },
  gravedigger: { icon: Skull, tone: 'bg-white/10 text-gray-300' },
  lantern: { icon: Flashlight, tone: 'bg-orange-400/10 text-orange-300' },
}

const HALL_PREVIEW = 5

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`

const oneDecimal = (value: number) =>
  value.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

function MedalIcon({
  medal,
  size = 'md',
}: {
  medal: MedalId
  size?: 'sm' | 'md'
}) {
  const { icon: Icon, tone } = MEDAL_STYLE[medal]
  return (
    <span
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center rounded-lg',
        tone,
        size === 'sm' ? 'h-6 w-6' : 'h-9 w-9'
      )}
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
    </span>
  )
}

/** Medal + count, e.g. a member's cabinet. */
function MedalCount({ medal, count }: { medal: MedalId; count: number }) {
  const label = `${MEDALS[medal].label}: ${count}×`
  return (
    <li
      title={label}
      aria-label={label}
      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/20 py-0.5 pr-2 pl-0.5 text-xs font-bold text-gray-100 tabular-nums"
    >
      <MedalIcon medal={medal} size="sm" />
      {count}
    </li>
  )
}

/**
 * "Conquistas e Hall da Fama": medals per season (Nostradamus, Kamikaze
 * certeiro, Lanterna…) and the group's all-time table of titles. Built from
 * closed seasons only, so nothing secret is shown.
 */
export default function HallOfFame({ groupId }: HallOfFameProps) {
  // The session id, not the current ranking: past members count too.
  const { data: session } = useSession()
  const currentUserId = session?.user?.id
  // Keyed by group so a stale response never shows under another group.
  const [loaded, setLoaded] = useState<GroupAchievementsAPIResponse | null>(
    null
  )
  const data = loaded?.groupId === groupId ? loaded : null
  const [open, setOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [pickedYear, setPickedYear] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    getGroupAchievements(groupId)
      .then((result) => {
        if (!cancelled) setLoaded(result)
      })
      // Not viewable or unavailable: the section is simply omitted.
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [groupId])

  if (!data || data.years.length === 0) return null

  const { hallOfFame, awards, years } = data
  const year =
    pickedYear !== null && years.includes(pickedYear) ? pickedYear : years[0]
  const topChampion = hallOfFame[0]
  const me = hallOfFame.find((entry) => entry.userId === currentUserId)
  const myAwards = awards.filter((award) => award.userId === currentUserId)
  const visibleHall = showAll ? hallOfFame : hallOfFame.slice(0, HALL_PREVIEW)

  const teaser =
    topChampion && topChampion.titles > 0
      ? `Maior campeão: ${topChampion.username} · ${plural(topChampion.titles, 'título', 'títulos')}`
      : `Medalhas de ${plural(years.length, 'temporada', 'temporadas')} do grupo`

  return (
    <section
      aria-labelledby="hall-title"
      className="rounded-3xl border border-white/10 bg-[#141414] p-3 shadow-xl sm:p-5"
    >
      <h2 id="hall-title">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="hall-content"
          className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-yellow-400/15 text-yellow-300">
              <Medal className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-lg font-bold text-white sm:text-xl">
                Conquistas e Hall da Fama
              </span>
              {!open && (
                <span className="block truncate text-xs font-normal text-gray-400">
                  {teaser}
                </span>
              )}
            </span>
          </span>
          <ChevronDown
            className={cn(
              'h-5 w-5 shrink-0 text-gray-400 transition-transform',
              open && 'rotate-180'
            )}
          />
        </button>
      </h2>

      <div id="hall-content" hidden={!open} className="mt-4 space-y-5">
        {me && <MyCabinet entry={me} awards={myAwards} />}

        <div>
          <h3 className="mb-2 px-1 text-sm font-bold tracking-wider text-gray-300 uppercase">
            Hall da Fama
          </h3>
          <ol className="space-y-2" aria-label="Hall da Fama do grupo">
            {visibleHall.map((entry, index) => (
              <HallRow
                key={entry.userId}
                entry={entry}
                rank={index + 1}
                isMe={entry.userId === currentUserId}
              />
            ))}
          </ol>
          {hallOfFame.length > HALL_PREVIEW && (
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-white/5 text-sm font-semibold text-white hover:bg-white/10"
            >
              {showAll ? 'Mostrar menos' : `Ver todos (${hallOfFame.length})`}
            </button>
          )}
        </div>

        <div>
          <h3 className="mb-2 px-1 text-sm font-bold tracking-wider text-gray-300 uppercase">
            Medalhas por temporada
          </h3>
          {years.length > 1 && (
            <div
              role="group"
              aria-label="Temporada"
              className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1"
            >
              {years.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setPickedYear(item)}
                  aria-pressed={item === year}
                  className={cn(
                    'min-h-11 shrink-0 rounded-xl px-4 text-sm font-bold tabular-nums transition-colors',
                    item === year
                      ? 'bg-primary-500 text-white'
                      : 'border border-white/10 bg-black/20 text-gray-300 hover:bg-white/10'
                  )}
                >
                  {item}
                </button>
              ))}
            </div>
          )}
          <SeasonAwards
            awards={awards.filter((award) => award.year === year)}
            currentUserId={currentUserId}
          />
        </div>

        <details className="group rounded-2xl border border-white/10 bg-black/20">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-gray-200">
            O que vale cada medalha
            <ChevronDown className="h-4 w-4 text-gray-400 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="space-y-2 px-4 pb-4">
            {MEDAL_IDS.map((medal) => (
              <li key={medal} className="flex items-start gap-3">
                <MedalIcon medal={medal} />
                <span className="text-sm">
                  <strong className="block text-white">
                    {MEDALS[medal].label}
                  </strong>
                  <span className="text-xs text-gray-400">
                    {MEDALS[medal].description}
                  </span>
                  {MEDALS[medal].about && (
                    <span className="mt-0.5 block text-xs text-gray-400 italic">
                      {MEDALS[medal].about}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </section>
  )
}

const medalCounts = (medals: HallOfFameEntry['medals']) =>
  MEDAL_IDS.flatMap((medal) =>
    medals[medal] ? [{ medal, count: medals[medal] }] : []
  )

function MyCabinet({
  entry,
  awards,
}: {
  entry: HallOfFameEntry
  awards: Award[]
}) {
  const counts = medalCounts(entry.medals)
  return (
    <div className="border-primary-400/30 bg-primary-500/10 rounded-2xl border p-4">
      <h3 className="text-sm font-bold text-white">Suas conquistas</h3>
      {counts.length === 0 ? (
        <p className="mt-1 text-sm text-gray-300">
          Nenhuma medalha ainda. A próxima temporada é sua chance.
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {counts.map(({ medal, count }) => {
            const yearsWon = awards
              .filter((award) => award.medal === medal)
              .map((award) => award.year)
            return (
              <li key={medal} className="flex items-center gap-3">
                <MedalIcon medal={medal} />
                <span className="min-w-0 text-sm">
                  <strong className="block text-white">
                    {MEDALS[medal].label}
                    {count > 1 && (
                      <span className="text-gray-300"> ×{count}</span>
                    )}
                  </strong>
                  <span className="block truncate text-xs text-gray-400">
                    {yearsWon.join(', ')}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function HallRow({
  entry,
  rank,
  isMe,
}: {
  entry: HallOfFameEntry
  rank: number
  isMe: boolean
}) {
  const counts = medalCounts(entry.medals).filter(
    ({ medal }) => medal !== 'champion'
  )
  return (
    <li
      className={cn(
        'rounded-2xl border p-3',
        isMe
          ? 'border-primary-400/40 bg-primary-500/10'
          : 'border-white/10 bg-black/20'
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-black tabular-nums',
            rank === 1
              ? 'text-primary-900 bg-yellow-300'
              : 'bg-white/10 text-gray-200'
          )}
        >
          {rank}º
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-white">
            {entry.username}
            {isMe && <span className="font-normal text-gray-400"> (você)</span>}
          </p>
          <p className="mt-0.5 text-xs text-gray-400">
            <span className={cn(entry.titles > 0 && 'text-yellow-200')}>
              {plural(entry.titles, 'título', 'títulos')}
            </span>
            {' · '}
            {plural(entry.podiums, 'pódio', 'pódios')}
            {' · '}
            {plural(entry.seasons, 'temporada', 'temporadas')}
            {' · média '}
            {oneDecimal(entry.averagePosition)}º
          </p>
        </div>
        {entry.titles > 0 && (
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-yellow-300/10 px-2 py-1 text-sm font-black text-yellow-300 tabular-nums"
            aria-hidden
          >
            <Crown className="h-4 w-4" />
            {entry.titles}
          </span>
        )}
      </div>
      {counts.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5 pl-12" aria-label="Medalhas">
          {counts.map(({ medal, count }) => (
            <MedalCount key={medal} medal={medal} count={count} />
          ))}
        </ul>
      )}
    </li>
  )
}

function SeasonAwards({
  awards,
  currentUserId,
}: {
  awards: Award[]
  currentUserId?: string
}) {
  const byMedal = MEDAL_IDS.flatMap((medal) => {
    const winners = awards.filter((award) => award.medal === medal)
    return winners.length > 0 ? [{ medal, winners }] : []
  })

  if (byMedal.length === 0) {
    return (
      <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-gray-400">
        Ninguém levou medalha nessa temporada.
      </p>
    )
  }

  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {byMedal.map(({ medal, winners }) => (
        <li
          key={medal}
          className="flex items-start gap-3 rounded-2xl border border-white/10 bg-black/20 p-3"
        >
          <MedalIcon medal={medal} />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-white">{MEDALS[medal].label}</p>
            {MEDALS[medal].about && (
              <p className="mt-0.5 text-[11px] text-gray-400 italic">
                {MEDALS[medal].about}
              </p>
            )}
            <ul className="mt-0.5 space-y-0.5 text-xs text-gray-300">
              {winners.map((award) => (
                <li key={award.userId}>
                  <span
                    className={cn(
                      award.userId === currentUserId && 'font-bold text-white'
                    )}
                  >
                    {award.userId === currentUserId ? 'Você' : award.username}
                  </span>
                  {award.detail && (
                    <span className="text-gray-400"> · {award.detail}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ul>
  )
}
