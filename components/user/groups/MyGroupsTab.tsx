import { DefaultValues } from '@/constants/constants'
import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { cn } from '@/lib/utils'
import type { ActiveSeasonAPIResponse } from '@/types/api'
import { UserBetGroup } from '@/types/domain'
import { Plus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import EmptyState from './EmptyState'
import GroupCard from './GroupCard'

interface MyGroupsTabProps {
  groups: UserBetGroup[]
  selectedGroupId?: string
  season?: ActiveSeasonAPIResponse | null
  seasonYear: number
  onCreateClick: () => void
  onSelectGroup: (group: UserBetGroup) => void
  onDeleteGroup: (groupId: string) => void
}

type Filter = 'all' | 'admin' | 'pending'

export default function MyGroupsTab({
  onSelectGroup,
  onDeleteGroup,
  groups,
  selectedGroupId,
  season,
  seasonYear,
  onCreateClick,
}: MyGroupsTabProps) {
  const { confirm } = useConfirmDialog()
  const [filter, setFilter] = useState<Filter>('all')

  const isAdmin = (group: UserBetGroup) =>
    !!group.roleGroupId &&
    group.roleGroupId === DefaultValues.adminGroupRule?.id
  const isPending = (group: UserBetGroup) =>
    !!group.requestStatusId &&
    group.requestStatusId === DefaultValues.pendingRequestStatus?.id

  const counts = {
    all: groups.length,
    admin: groups.filter(isAdmin).length,
    pending: groups.filter(isPending).length,
  }

  const visibleGroups = useMemo(
    () =>
      [...groups]
        .filter((group) =>
          filter === 'admin'
            ? isAdmin(group)
            : filter === 'pending'
              ? isPending(group)
              : true
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [groups, filter]
  )

  const handleDeleteGroup = async (groupId: string) => {
    const group = groups.find((g) => g.groupId === groupId)
    const result = await confirm({
      title: group ? `Grupo: ${group.name}` : 'Atenção',
      message: 'Deseja seguir com a ação?',
      confirmText: 'Sim',
      cancelText: 'Não',
      variant: 'danger',
    })

    if (result) {
      onDeleteGroup(groupId)
    }
  }

  const handleSelectGroup = (groupId: string) => {
    const group = groups.find(
      (group) => isAdmin(group) && group.groupId == groupId
    )
    if (!group) return
    onSelectGroup(group)
  }

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'admin', label: 'Administro' },
    { id: 'pending', label: 'Pendentes' },
  ]

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {groups.length > 0 ? (
          <div
            className="flex gap-1.5 overflow-x-auto pb-1"
            role="group"
            aria-label="Filtrar meus grupos"
          >
            {filters.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                aria-pressed={filter === item.id}
                disabled={item.id !== 'all' && counts[item.id] === 0}
                className={cn(
                  'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                  filter === item.id
                    ? 'border-primary-400/50 bg-primary-500/20 text-primary-100'
                    : 'border-white/10 bg-white/5 text-gray-400 hover:text-white'
                )}
              >
                {item.label}
                <span className="ml-1.5 tabular-nums opacity-70">
                  {counts[item.id]}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}

        <button
          type="button"
          onClick={onCreateClick}
          className="btn-primary rounded-xl px-5 py-2.5"
        >
          <Plus className="h-5 w-5" />
          Criar novo grupo
        </button>
      </div>

      {groups.length > 0 ? (
        visibleGroups.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visibleGroups.map((group) => (
              <GroupCard
                key={group.groupId}
                group={group}
                isSelected={group.groupId === selectedGroupId}
                variant="my-group"
                season={season}
                seasonYear={seasonYear}
                onDeleteGroup={handleDeleteGroup}
                onExitGroup={handleDeleteGroup}
                onSelectGroup={handleSelectGroup}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Users}
            title="Nada por aqui."
            description="Nenhum grupo corresponde a este filtro."
          />
        )
      ) : (
        <EmptyState
          icon={Users}
          title="Você ainda não está em nenhum grupo."
          description="Crie um grupo e chame a galera, ou procure um grupo para entrar."
          action={
            <button
              type="button"
              onClick={onCreateClick}
              className="btn-primary rounded-xl px-5 py-2.5"
            >
              <Plus className="h-5 w-5" />
              Criar meu grupo
            </button>
          }
        />
      )}
    </div>
  )
}
