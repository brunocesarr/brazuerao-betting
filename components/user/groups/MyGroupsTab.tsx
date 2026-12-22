import { DefaultValues } from '@/constants/constants'
import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { cn } from '@/lib/utils'
import type { ActiveSeasonAPIResponse } from '@/types/api'
import { type UserBetGroup } from '@/types/domain'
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
  onDeleteGroup: (groupId: string, confirmName: string) => void
  onLeaveGroup: (groupId: string) => void
}

type Filter = 'all' | 'admin' | 'pending'

export default function MyGroupsTab({
  onSelectGroup,
  onDeleteGroup,
  onLeaveGroup,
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
    if (!group) return
    const result = await confirm({
      title: `Apagar o grupo ${group.name}`,
      message:
        'O grupo será apagado para todos, com as apostas e o histórico de todas as temporadas. Não há como desfazer. Se você só quer sair, use "Sair do grupo": ele passa para outro participante.',
      confirmText: 'Apagar grupo',
      cancelText: 'Cancelar',
      variant: 'danger',
      requireText: group.name,
    })

    if (result) {
      onDeleteGroup(groupId, group.name)
    }
  }

  const handleLeaveGroup = async (groupId: string) => {
    const group = groups.find((g) => g.groupId === groupId)
    if (!group) return
    const pending = isPending(group)
    const result = await confirm({
      title: pending ? 'Cancelar solicitação' : `Sair do grupo ${group.name}`,
      message: pending
        ? 'Sua solicitação para entrar no grupo será cancelada.'
        : group.isOwner
          ? 'O grupo passa para outro administrador (ou, se não houver, para o participante mais antigo), que vira o novo criador. Sua aposta neste grupo deixa de contar.'
          : 'Sua aposta neste grupo deixa de contar no ranking. Deseja sair?',
      confirmText: pending ? 'Cancelar solicitação' : 'Sair',
      cancelText: 'Voltar',
      variant: 'danger',
    })

    if (result) {
      onLeaveGroup(groupId)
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
    <div className="min-w-0 p-3 sm:p-6">
      <div className="mb-5 flex min-w-0 flex-col gap-3 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
        {groups.length > 0 ? (
          <div
            className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1"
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
                  'shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:px-3.5',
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
          className="btn-primary min-h-11 w-full rounded-xl px-5 py-2.5 sm:w-auto"
        >
          <Plus className="h-5 w-5" />
          Criar novo grupo
        </button>
      </div>

      {groups.length > 0 ? (
        visibleGroups.length > 0 ? (
          /*
            grid-cols-1 = repeat(1, minmax(0,1fr)). Sem ele a coluna implícita
            é "auto" e cresce até o nome do grupo (truncate/nowrap), estourando
            a largura da tela no mobile.
          */
          <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visibleGroups.map((group) => (
              <GroupCard
                key={group.groupId}
                group={group}
                isSelected={group.groupId === selectedGroupId}
                variant="my-group"
                season={season}
                seasonYear={seasonYear}
                onDeleteGroup={handleDeleteGroup}
                onExitGroup={handleLeaveGroup}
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
