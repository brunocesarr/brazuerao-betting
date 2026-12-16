'use client'

import {
  getAllRequestStatus,
  getLeaderboardGroups,
  getScoreForLeaderboardGroup,
} from '@/services/brazuerao.service'
import { type LeaderboardEntry, type UserBetGroup } from '@/types/domain'
import { ArrowRight, Crown, Lock, Search, Users } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ordinal } from './home-phase'

/** Groups shown on the home (each one costs a leaderboard request). */
const MAX_GROUPS = 3

interface GroupSnapshot {
  groupId: string
  name: string
  isPrivate: boolean
  participants: number
  me: LeaderboardEntry | null
  leader: LeaderboardEntry | null
}

interface MyGroupsSnapshotProps {
  userId: string
  year: number
  /** Bets are open: offer "bet now" when the user has no bet yet. */
  canBet: boolean
}

function SnapshotCard({
  snapshot,
  canBet,
}: {
  snapshot: GroupSnapshot
  canBet: boolean
}) {
  const { me, leader, participants } = snapshot
  const notStarted = !leader || leader.totalScore === 0

  return (
    <article className="flex flex-col rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] to-white/[0.02] p-5 transition-colors hover:border-primary-400/40">
      <header className="mb-4 flex items-center justify-between gap-2">
        <h3 className="truncate font-semibold">{snapshot.name}</h3>
        {snapshot.isPrivate ? (
          <Lock
            className="h-4 w-4 shrink-0 text-gray-400"
            aria-label="Grupo privado"
          />
        ) : (
          <Users
            className="h-4 w-4 shrink-0 text-gray-400"
            aria-label="Grupo público"
          />
        )}
      </header>

      {!me ? (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <p className="text-sm text-gray-300">
            {canBet
              ? 'Você ainda não tem aposta neste grupo.'
              : 'Você não tem aposta neste grupo nesta temporada.'}
          </p>
          {canBet && (
            <Link
              href={`/betting?groupId=${snapshot.groupId}`}
              className="inline-flex w-fit items-center gap-1 rounded-lg bg-yellow-400 px-3 py-1.5 text-sm font-bold text-gray-900 transition-colors hover:bg-yellow-300"
            >
              Apostar agora
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      ) : notStarted ? (
        <div className="flex-1">
          <p className="text-3xl font-extrabold">{participants}</p>
          <p className="text-sm text-gray-300">participantes na disputa</p>
          <p className="mt-4 text-sm text-primary-200">
            ⚽ O ranking começa com a bola rolando.
          </p>
        </div>
      ) : (
        <div className="flex-1">
          <div className="flex items-baseline gap-2">
            <span
              className={`text-5xl font-extrabold ${
                me.position === 1 ? 'text-yellow-300' : 'text-white'
              }`}
            >
              {ordinal(me.position)}
            </span>
            <span className="text-sm text-gray-400">de {participants}</span>
          </div>
          <p className="mt-1 text-sm text-gray-300">
            <strong className="text-white">{me.totalScore}</strong> pontos
          </p>

          <div className="mt-4 rounded-lg bg-black/20 px-3 py-2 text-sm">
            {me.position === 1 ? (
              <span className="flex items-center gap-2 font-semibold text-yellow-300">
                <Crown className="h-4 w-4" aria-hidden="true" />
                Você lidera! Segure a ponta.
              </span>
            ) : (
              leader && (
                <span className="text-gray-300">
                  Líder:{' '}
                  <strong className="text-white">{leader.username}</strong> ·{' '}
                  {leader.totalScore} pts
                  <span className="block text-primary-200">
                    Você está a {leader.totalScore - me.totalScore} pts do topo
                  </span>
                </span>
              )
            )}
          </div>
        </div>
      )}
    </article>
  )
}

/** The signed-in user's position in their groups for the active season. */
export default function MyGroupsSnapshot({
  userId,
  year,
  canBet,
}: MyGroupsSnapshotProps) {
  const [snapshots, setSnapshots] = useState<GroupSnapshot[] | null>(null)
  const [totalGroups, setTotalGroups] = useState(0)

  useEffect(() => {
    let active = true

    const load = async () => {
      try {
        const [groups, statuses] = await Promise.all([
          getLeaderboardGroups(year),
          getAllRequestStatus().catch(() => []),
        ])

        const approvedId = (
          (statuses ?? []) as { id: string; status: string }[]
        ).find((status) => status.status?.toUpperCase() === 'APPROVED')?.id

        // Only groups the user really belongs to (pending requests excluded
        // when the status list is available).
        const mine = (Array.isArray(groups) ? groups : []).filter(
          (group: UserBetGroup) =>
            group.userId === userId &&
            (!approvedId || group.requestStatusId === approvedId)
        )
        const selected = mine.slice(0, MAX_GROUPS)

        const boards = await Promise.allSettled(
          selected.map((group) =>
            getScoreForLeaderboardGroup(group.groupId, year)
          )
        )

        const result = selected.map((group, index) => {
          const board = boards[index]
          const entries =
            board.status === 'fulfilled' && Array.isArray(board.value)
              ? board.value
              : []
          return {
            groupId: group.groupId,
            name: group.name,
            isPrivate: group.isPrivate,
            participants: entries.length,
            me: entries.find((entry) => entry.userId === userId) ?? null,
            leader: entries[0] ?? null,
          }
        })

        if (active) {
          setTotalGroups(mine.length)
          setSnapshots(result)
        }
      } catch (error) {
        console.error('[home] Failed to load group snapshot:', error)
        if (active) setSnapshots([])
      }
    }

    load()
    return () => {
      active = false
    }
  }, [userId, year])

  return (
    <section className="pb-16" aria-labelledby="my-groups-title">
      <div className="container mx-auto max-w-6xl px-4">
        <div className="mb-6 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-sm font-semibold tracking-wide text-primary-300 uppercase">
              Seus grupos
            </p>
            <h2 id="my-groups-title" className="text-3xl font-bold">
              Sua disputa em {year}
            </h2>
          </div>
          <Link
            href="/leaderboard"
            className="group inline-flex items-center gap-1 text-sm font-semibold text-yellow-300 hover:text-yellow-200"
          >
            Ver classificação completa
            <ArrowRight
              className="h-4 w-4 transition-transform group-hover:translate-x-1"
              aria-hidden="true"
            />
          </Link>
        </div>

        {snapshots === null ? (
          <div className="grid gap-4 md:grid-cols-3" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-48 animate-pulse rounded-2xl bg-white/5"
              />
            ))}
          </div>
        ) : snapshots.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
            <Search className="h-10 w-10 text-primary-300" aria-hidden="true" />
            <div>
              <p className="text-lg font-semibold">
                Você ainda não está em nenhum grupo
              </p>
              <p className="text-sm text-gray-400">
                Bolão bom é com a galera. Entre em um grupo ou crie o seu.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link
                href="/user/groups?activeTab=find-groups"
                className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-gray-900 hover:bg-yellow-300"
              >
                Encontrar grupos
              </Link>
              <Link
                href="/user/groups"
                className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold hover:bg-white/10"
              >
                Criar meu grupo
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              {snapshots.map((snapshot) => (
                <SnapshotCard
                  key={snapshot.groupId}
                  snapshot={snapshot}
                  canBet={canBet}
                />
              ))}
            </div>
            {totalGroups > MAX_GROUPS && (
              <p className="mt-4 text-center text-sm text-gray-400">
                E mais {totalGroups - MAX_GROUPS} grupo(s).{' '}
                <Link
                  href="/user/groups"
                  className="font-semibold text-primary-300 hover:underline"
                >
                  Ver todos
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
