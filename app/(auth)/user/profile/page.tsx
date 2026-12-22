'use client'

import ProfileAdminCard from '@/components/user/profile/ProfileAdminCard'
import ProfileBetStatus from '@/components/user/profile/ProfileBetStatus'
import { ProfileForm } from '@/components/user/profile/ProfileForm'
import ProfileGroups from '@/components/user/profile/ProfileGroups'
import { ProfileHeader } from '@/components/user/profile/ProfileHeader'
import { ProfileSkeleton } from '@/components/user/profile/ProfileSkeleton'
import PushNotificationsCard from '@/components/user/profile/PushNotificationsCard'
import { DefaultValues } from '@/constants/constants'
import { useAuth } from '@/lib/contexts/AuthContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { useIsSiteAdmin } from '@/lib/hooks/useIsSiteAdmin'
import {
  AlertTriangle,
  BookOpen,
  ChevronRight,
  ListOrdered,
  Trophy,
  UserCog,
  Users,
} from 'lucide-react'
import Link from 'next/link'

export default function ProfilePage() {
  const { user, userGroups, userBets, isLoading, isSaving, updateProfile } =
    useAuth()
  const { year: seasonYear, season } = useSeason()
  // Hooks must run before any early return below.
  const { isSiteAdmin } = useIsSiteAdmin(user?.id)

  if (isLoading && !user) {
    return (
      <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-16 sm:pt-10">
        <div className="mx-auto max-w-6xl px-3 sm:px-4">
          <ProfileSkeleton />
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#1a1a1a] px-3 pt-10">
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-3xl border border-red-500/20 bg-red-500/[0.07] p-8 text-center">
          <AlertTriangle className="h-8 w-8 text-red-300" />
          <p className="font-semibold text-red-100">Falha ao carregar perfil</p>
          <p className="text-sm text-gray-400">
            Recarregue a página ou entre novamente.
          </p>
        </div>
      </div>
    )
  }

  const seasonBets = (userBets ?? []).filter((bet) => bet.season === seasonYear)
  const adminCount = userGroups.filter(
    (group) =>
      group.isOwner ||
      (!!group.roleGroupId &&
        group.roleGroupId === DefaultValues.adminGroupRule?.id)
  ).length

  const quickLinks = [
    { href: '/betting', label: 'Minha aposta', icon: ListOrdered },
    { href: '/user/groups', label: 'Grupos', icon: Users },
    { href: '/leaderboard', label: 'Ranking', icon: Trophy },
    { href: `/rules?season=${seasonYear}`, label: 'Regras', icon: BookOpen },
  ]

  return (
    <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-16 sm:pt-10">
      <div className="mx-auto max-w-6xl space-y-6 px-3 sm:px-4">
        <ProfileHeader
          user={user}
          stats={[
            { label: 'Grupos', value: userGroups.length },
            { label: 'Administro', value: adminCount },
            { label: `Apostas ${seasonYear}`, value: seasonBets.length },
          ]}
        />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <main className="space-y-6">
            <ProfileGroups
              groups={userGroups}
              season={season}
              seasonYear={seasonYear}
            />

            <section className="rounded-3xl border border-white/10 bg-[#141414] p-4 shadow-xl sm:p-6">
              <div className="mb-5 flex items-start gap-3">
                <span className="bg-primary-500/15 text-primary-300 grid h-9 w-9 shrink-0 place-items-center rounded-xl">
                  <UserCog className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white sm:text-lg">
                    Informações da conta
                  </h2>
                  <p className="text-xs text-gray-400">
                    Seu nome aparece nos rankings e nas apostas dos grupos.
                  </p>
                </div>
              </div>
              <ProfileForm
                user={user}
                onSubmit={updateProfile}
                isUpdating={isLoading || isSaving}
              />
            </section>
          </main>

          <aside className="space-y-6 lg:sticky lg:top-24">
            {isSiteAdmin && <ProfileAdminCard />}

            <ProfileBetStatus
              bets={seasonBets}
              seasonYear={seasonYear}
              seasonStatus={season?.status}
            />

            <PushNotificationsCard />

            <nav
              aria-label="Atalhos"
              className="rounded-3xl border border-white/10 bg-[#141414] p-2"
            >
              {quickLinks.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="group flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-semibold text-gray-200 transition-colors hover:bg-white/5 hover:text-white"
                >
                  <span className="text-primary-300 grid h-8 w-8 place-items-center rounded-lg bg-white/5">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="flex-1">{label}</span>
                  <ChevronRight className="h-4 w-4 text-gray-500 transition-transform group-hover:translate-x-0.5" />
                </Link>
              ))}
            </nav>
          </aside>
        </div>
      </div>
    </div>
  )
}
