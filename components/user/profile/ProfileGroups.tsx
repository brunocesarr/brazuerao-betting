import {
  getGroupSeasonStatus,
  STATUS_TONE_CLASSES,
} from '@/components/user/groups/group-status'
import { DefaultValues } from '@/constants/constants'
import { cn } from '@/lib/utils'
import type { ActiveSeasonAPIResponse } from '@/types/api'
import type { UserBetGroup } from '@/types/domain'
import {
  BookOpen,
  Crown,
  ListOrdered,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react'
import Link from 'next/link'

interface ProfileGroupsProps {
  groups: UserBetGroup[]
  season?: ActiveSeasonAPIResponse | null
  seasonYear: number
}

export default function ProfileGroups({
  groups,
  season,
  seasonYear,
}: ProfileGroupsProps) {
  const sorted = [...groups].sort((a, b) => a.name.localeCompare(b.name))

  return (
    <section className="rounded-3xl border border-white/10 bg-[#141414] p-4 shadow-xl sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="bg-primary-500/15 text-primary-300 grid h-9 w-9 shrink-0 place-items-center rounded-xl">
            <Users className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-white sm:text-lg">
              Meus grupos
            </h2>
            <p className="text-xs text-gray-400">
              Status de cada grupo na temporada {seasonYear}.
            </p>
          </div>
        </div>
        {groups.length > 0 && (
          <Link
            href="/user/groups"
            className="text-primary-200 hover:text-primary-100 text-sm font-semibold"
          >
            Gerenciar grupos →
          </Link>
        )}
      </div>

      {sorted.length > 0 ? (
        <ul className="space-y-2">
          {sorted.map((group) => {
            const isPending =
              !!group.requestStatusId &&
              group.requestStatusId === DefaultValues.pendingRequestStatus?.id
            const isAdmin =
              group.isOwner ||
              (!!group.roleGroupId &&
                group.roleGroupId === DefaultValues.adminGroupRule?.id)
            const status = getGroupSeasonStatus(
              group,
              season?.status,
              seasonYear
            )
            const tone = STATUS_TONE_CLASSES[status.tone]

            return (
              <li
                key={group.groupId}
                className="hover:border-primary-400/30 flex flex-col gap-3 rounded-2xl border border-white/10 bg-black/20 p-3 transition-colors sm:flex-row sm:items-center sm:justify-between sm:p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="bg-primary-600/30 text-primary-100 grid h-10 w-10 shrink-0 place-items-center rounded-xl font-black uppercase">
                    {group.name.charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-white">
                        {group.name}
                      </p>
                      {group.isPrivate && (
                        <Lock className="h-3 w-3 text-gray-500" />
                      )}
                      {isAdmin && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                            group.isOwner
                              ? 'from-yellow-300 to-yellow-600 text-primary-900 bg-gradient-to-r'
                              : 'bg-primary-500/20 text-primary-100'
                          )}
                        >
                          {group.isOwner ? (
                            <Crown className="h-3 w-3" />
                          ) : (
                            <ShieldCheck className="h-3 w-3" />
                          )}
                          {group.isOwner ? 'Criador' : 'Admin'}
                        </span>
                      )}
                    </div>
                    {isPending ? (
                      <p className="text-xs text-yellow-200">
                        Aguardando aprovação
                      </p>
                    ) : (
                      <span
                        className={cn(
                          'mt-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                          tone.chip
                        )}
                      >
                        <span
                          className={cn('h-1.5 w-1.5 rounded-full', tone.dot)}
                        />
                        {status.label}
                      </span>
                    )}
                    {group.challenge && (
                      <p className="mt-1 line-clamp-1 text-xs text-gray-500">
                        🎯 {group.challenge}
                      </p>
                    )}
                  </div>
                </div>

                {!isPending && (
                  <div className="flex shrink-0 gap-2">
                    {status.canBet && (
                      <Link
                        href={`/betting?groupId=${encodeURIComponent(group.groupId)}`}
                        className="btn-primary flex-1 rounded-xl px-3 py-2 text-xs sm:flex-none"
                      >
                        <ListOrdered className="h-3.5 w-3.5" />
                        Apostar
                      </Link>
                    )}
                    <Link
                      href={`/rules?season=${seasonYear}&groupId=${encodeURIComponent(group.groupId)}`}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-gray-200 transition-colors hover:bg-white/10 sm:flex-none"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Regras
                    </Link>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="border-primary-500/20 rounded-2xl border border-dashed px-5 py-10 text-center">
          <Users className="text-primary-300 mx-auto h-10 w-10" />
          <p className="mt-3 font-semibold text-white">
            Você ainda não está em nenhum grupo
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-gray-400">
            Crie seu grupo e chame a galera, ou peça para entrar em um que já
            existe.
          </p>
          <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
            <Link href="/user/groups" className="btn-primary rounded-xl">
              <Plus className="h-4 w-4" />
              Criar um grupo
            </Link>
            <Link
              href="/user/groups?activeTab=find-groups"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-6 py-2.5 font-semibold text-gray-200 transition-colors hover:bg-white/10"
            >
              <Search className="h-4 w-4" />
              Procurar grupos
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}
